"""上游转发：OpenAI / Anthropic 双协议、多上游路由、流式透传、按 Token 原子计费。

计费要点：
- 每个请求同时校验账户余额与单 Key 额度（llm_api_keys.quota），并发下用条件 UPDATE 防超扣。
- 流式请求在响应真正结束后，另开数据库会话写入用量与账本。
- 所有请求返回 X-Request-Id / X-Upstream / X-Cost 等可追踪响应头。
"""

from __future__ import annotations

import asyncio
import json
import secrets
import time
from datetime import datetime
from typing import Any, AsyncIterator, Optional, Tuple

import httpx
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

from app.auth import verify_api_key
from app.config import settings
from app.credits import charge_and_record
from app.database import SessionLocal
from app.models import ApiKey, User
from app.ratelimit import limiter
from app.sessions import password_fingerprint, verify_session_token
from app.upstreams import (
    Upstream,
    candidate_upstreams,
    compute_cost,
    effective_target,
    infer_provider,
)

client = httpx.AsyncClient(timeout=httpx.Timeout(settings.UPSTREAM_TIMEOUT_SECONDS, connect=30.0))


def _client_ip(request: Request) -> Optional[str]:
    cf = request.headers.get("cf-connecting-ip")
    if cf:
        return cf.strip()[:64]
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()[:64]
    return request.client.host[:64] if request.client else None


REASONING_MAP = {
    "minimal": "off",
    "none": "off",
    "low": "low",
    "medium": "high",
    "high": "max",
    "xhigh": "max",
    "max": "max",
}


class _UpstreamRetryable(Exception):
    def __init__(self, detail):
        super().__init__(detail)
        self.detail = detail


class ProxyContext:
    def __init__(self, user_id: int, key_id: int, allowed_models: set[str], balance: float):
        self.user_id = user_id
        self.key_id = key_id
        self.allowed_models = allowed_models
        self.balance = balance


def _extract_bearer(authorization: Optional[str], x_api_key: Optional[str]) -> str:
    raw = authorization or x_api_key or ""
    if raw.startswith("Bearer "):
        raw = raw[7:]
    return raw.strip()


def get_proxy_context(authorization: Optional[str], x_api_key: Optional[str]) -> ProxyContext:
    api_key = _extract_bearer(authorization, x_api_key)
    if not api_key:
        raise HTTPException(status_code=401, detail="Missing API key")
    db = SessionLocal()
    try:
        if api_key.startswith("xkb_sess_"):
            # 工作台在线对话使用登录会话令牌，无需把 API Key 明文放进浏览器；
            # 用量记在账号最早启用且未过期的 Key 上，仍受余额 / Key 额度约束。
            payload = verify_session_token(api_key)
            if not payload:
                raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
            user = db.query(User).filter(User.id == int(payload.get("uid") or 0)).first()
            if not user:
                raise HTTPException(status_code=404, detail="User not found")
            if not user.is_active:
                raise HTTPException(status_code=403, detail="账号已被停用")
            if payload.get("pw") != password_fingerprint(user.password_hash):
                raise HTTPException(status_code=401, detail="登录已失效，请重新登录")
            now = datetime.utcnow()
            key = (
                db.query(ApiKey)
                .filter(
                    ApiKey.user_id == user.id,
                    ApiKey.is_active == True,  # noqa: E712
                    (ApiKey.expires_at.is_(None)) | (ApiKey.expires_at > now),
                )
                .order_by(ApiKey.id.asc())
                .first()
            )
            if not key:
                raise HTTPException(status_code=403, detail="你还没有可用的 API Key，请先在「API Key」页面新建或启用一把")
            if float(user.balance) <= 0:
                raise HTTPException(status_code=402, detail="额度已用尽，请签到或兑换额度后再试")
            if key.quota is not None and float(key.used) >= float(key.quota):
                raise HTTPException(status_code=402, detail="该 API Key 的额度已用尽，请新建 Key 或提高额度")
            allowed = {m.strip() for m in (key.allowed_models or "").split(",") if m.strip()}
            key.last_used = now
            db.commit()
            return ProxyContext(key.user_id, key.id, allowed, float(user.balance))
        key = verify_api_key(db, api_key)
        if not key:
            raise HTTPException(status_code=401, detail="Invalid API key")
        if key.expires_at is not None and key.expires_at < datetime.utcnow():
            raise HTTPException(status_code=401, detail="API key 已过期")
        user = db.query(User).filter(User.id == key.user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if not user.is_active:
            raise HTTPException(status_code=403, detail="账号已被停用")
        if float(user.balance) <= 0:
            raise HTTPException(status_code=402, detail="额度已用尽，请签到或兑换额度后再试")
        if key.quota is not None and float(key.used) >= float(key.quota):
            raise HTTPException(status_code=402, detail="该 API Key 的额度已用尽，请新建 Key 或提高额度")
        allowed = {m.strip() for m in (key.allowed_models or "").split(",") if m.strip()}
        return ProxyContext(key.user_id, key.id, allowed, float(user.balance))
    finally:
        db.close()


def _check_allowed(ctx: ProxyContext, model: str) -> None:
    if not ctx.allowed_models:
        return
    for pat in ctx.allowed_models:
        if pat == model or (pat.endswith("*") and model.startswith(pat[:-1])) or pat == "*":
            return
    raise HTTPException(status_code=403, detail={"code": "model_not_allowed", "message": f"该 API Key 不允许调用模型 {model}"})


def _prepare_body(body: dict, up: Upstream) -> dict:
    payload = dict(body)
    payload.pop("_path", None)
    reasoning = payload.get("reasoning_effort")
    if reasoning:
        if up.supports_reasoning:
            payload["reasoning_effort"] = REASONING_MAP.get(reasoning, reasoning)
        else:
            payload.pop("reasoning_effort", None)
    if payload.get("stream") and up.supports_stream_usage:
        payload.setdefault("stream_options", {"include_usage": True})
    return payload


def _extract_usage(data: dict) -> Tuple[int, int, int]:
    usage = data.get("usage") or {}
    p = int(usage.get("prompt_tokens") or usage.get("input_tokens") or 0)
    c = int(usage.get("completion_tokens") or usage.get("output_tokens") or 0)
    t = int(usage.get("total_tokens") or (p + c))
    return p, c, t


def _normalize_message(data: dict) -> dict:
    try:
        for choice in data.get("choices") or []:
            msg = choice.get("message")
            if not isinstance(msg, dict):
                continue
            content = msg.get("content")
            if content is None or content == "":
                fallback = msg.get("reasoning_content") or msg.get("reasoning") or ""
                if fallback:
                    msg["content"] = fallback
                    msg["reasoning_content"] = fallback
    except Exception:
        pass
    return data


def _estimate_tokens(text: str) -> int:
    if not text:
        return 0
    return max(1, len(text) // 2)


def _resolve_candidates(model: str):
    provider, upstream_model = effective_target(model)
    if not provider:
        inferred = infer_provider(model)
        if inferred:
            provider = inferred
    candidates = candidate_upstreams(provider)
    if not candidates:
        raise HTTPException(status_code=503, detail="No upstream available")
    if not settings.UPSTREAM_FAILOVER:
        candidates = candidates[:1]
    attempts = min(settings.MAX_UPSTREAM_ATTEMPTS, len(candidates))
    return upstream_model, candidates[:attempts]


async def _call_sync(ctx: ProxyContext, found: list[str], payload_base: dict, path: str) -> Tuple[Any, str, str, float]:
    """非流式调用：返回 (data, upstream_name, upstream_model, latency_ms)。"""
    model = found[0]
    candidates = found[1]
    last_error: Any = "unknown"
    started = time.monotonic()
    for idx, up in enumerate(candidates):
        payload = _prepare_body(payload_base, up)
        payload["model"] = model
        url = up.endpoint(path)
        try:
            resp = await client.post(url, json=payload, headers=up.headers())
        except (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError) as exc:
            last_error = f"Upstream unreachable: {exc}"
            if idx < len(candidates) - 1:
                await asyncio.sleep(settings.RETRY_BACKOFF_SECONDS * (idx + 1))
                continue
            raise HTTPException(status_code=502, detail=last_error)
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=f"Upstream unreachable: {exc}")
        if resp.status_code >= 400:
            try:
                err_body = resp.json()
            except Exception:
                err_body = resp.text[:400]
            if resp.status_code == 429 or resp.status_code >= 500:
                last_error = {"upstream": up.name, "status": resp.status_code, "error": err_body}
                if idx < len(candidates) - 1:
                    await asyncio.sleep(settings.RETRY_BACKOFF_SECONDS * (idx + 1))
                    continue
                raise HTTPException(status_code=502, detail=last_error)
            raise HTTPException(status_code=resp.status_code, detail={"upstream": up.name, "error": err_body})
        try:
            data = resp.json()
        except Exception:
            last_error = "Upstream returned non-JSON response"
            if idx < len(candidates) - 1:
                continue
            raise HTTPException(status_code=502, detail=last_error)
        return _normalize_message(data), up.name, model, (time.monotonic() - started) * 1000
    raise HTTPException(status_code=502, detail=last_error)


async def _open_stream(ctx: ProxyContext, found: list[str], payload_base: dict, path: str) -> Tuple[Any, Upstream, str, float]:
    """打开上游流：返回 (stream_response, upstream, upstream_model, latency_ms)。"""
    model = found[0]
    candidates = found[1]
    last_error: Any = "unknown"
    started = time.monotonic()
    for idx, up in enumerate(candidates):
        payload = _prepare_body(payload_base, up)
        payload["model"] = model
        payload["stream"] = True
        url = up.endpoint(path)
        req = client.build_request("POST", url, json=payload, headers={**up.headers(), "Accept": "text/event-stream"})
        try:
            resp = await client.send(req, stream=True)
        except (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError) as exc:
            last_error = f"Upstream unreachable: {exc}"
            if idx < len(candidates) - 1:
                await asyncio.sleep(settings.RETRY_BACKOFF_SECONDS * (idx + 1))
                continue
            raise HTTPException(status_code=502, detail=last_error)
        if resp.status_code >= 400:
            body = (await resp.aread()).decode("utf-8", "replace")[:400]
            await resp.aclose()
            if resp.status_code == 429 or resp.status_code >= 500:
                last_error = {"upstream": up.name, "status": resp.status_code, "error": body}
                if idx < len(candidates) - 1:
                    await asyncio.sleep(settings.RETRY_BACKOFF_SECONDS * (idx + 1))
                    continue
                raise HTTPException(status_code=502, detail=last_error)
            raise HTTPException(status_code=resp.status_code, detail={"upstream": up.name, "error": body})
        return resp, up, model, (time.monotonic() - started) * 1000
    raise HTTPException(status_code=502, detail=last_error)


async def _charge(
    ctx: ProxyContext,
    *,
    endpoint: str,
    requested_model: str,
    upstream: str,
    upstream_model: str,
    prompt_tokens: int,
    completion_tokens: int,
    total_tokens: int,
    cost: float,
    ip: Optional[str],
    latency_ms: int,
    request_id: str,
) -> Tuple[bool, str, float]:
    db = SessionLocal()
    try:
        return charge_and_record(
            db,
            user_id=ctx.user_id,
            key_id=ctx.key_id,
            cost=cost,
            model=requested_model,
            endpoint=endpoint,
            alias=requested_model,
            upstream=upstream,
            upstream_model=upstream_model,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
            ip_address=ip,
            latency_ms=latency_ms,
            request_id=request_id,
        )
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def _upstream_by_name(name: str) -> Upstream:
    from app.upstreams import registry

    return registry[name]


async def proxy_chat_completions(request: Request, authorization: Optional[str], x_api_key: Optional[str]):
    started = time.monotonic()
    ctx = get_proxy_context(authorization, x_api_key)
    body = await request.json()
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="请求体必须是 JSON 对象")
    requested_model = str(body.get("model") or "")
    if not requested_model:
        raise HTTPException(status_code=400, detail="缺少 model")
    _check_allowed(ctx, requested_model)
    found = _resolve_candidates(requested_model)
    stream = bool(body.get("stream"))
    ip = _client_ip(request)
    request_id = "req_" + secrets.token_hex(8)

    await limiter.acquire(ctx.user_id)
    handed_off = False
    try:
        if not stream:
            path = str(body.get("_path") or "/chat/completions")
            data, up_name, up_model, latency = await _call_sync(ctx, list(found), body, path)
            up = _upstream_by_name(up_name)
            p, c, t = _extract_usage(data)
            cost = compute_cost(up, p, c)
            ok, reason, bal = await _charge(
                ctx, endpoint=path, requested_model=requested_model, upstream=up_name, upstream_model=up_model,
                prompt_tokens=p, completion_tokens=c, total_tokens=t, cost=float(cost), ip=ip,
                latency_ms=int(latency), request_id=request_id,
            )
            if not ok:
                raise HTTPException(status_code=402, detail="Key 额度或账户余额不足" if reason == "key_quota_exceeded" else "额度已用尽")
            if isinstance(data, dict):
                data["model"] = requested_model
            resp = JSONResponse(content=data, status_code=200)
            resp.headers["X-Balance-Remaining"] = str(bal)
            resp.headers["X-Upstream"] = up_name
            resp.headers["X-Upstream-Model"] = up_model
            resp.headers["X-Cost"] = str(float(cost))
            resp.headers["X-Request-Id"] = request_id
            return resp

        path = str(body.get("_path") or "/chat/completions")
        resp, up, up_model, latency0 = await _open_stream(ctx, list(found), body, path)
        handed_off = True

        async def gen() -> AsyncIterator[bytes]:
            buffer = ""
            pt = ct = tt = 0
            content_parts: list[str] = []
            status = "ok"
            try:
                async for chunk in resp.aiter_bytes():
                    if not chunk:
                        continue
                    yield chunk
                    try:
                        buffer += chunk.decode("utf-8", "ignore")
                    except Exception:
                        continue
                    lines = buffer.split("\n")
                    buffer = lines.pop()
                    for line in lines:
                        line = line.strip()
                        if not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if not raw or raw == "[DONE]":
                            continue
                        try:
                            obj = json.loads(raw)
                        except json.JSONDecodeError:
                            continue
                        if obj.get("usage"):
                            pt, ct, tt = _extract_usage(obj)
                        for ch in obj.get("choices") or []:
                            delta = ch.get("delta") or {}
                            piece = delta.get("content")
                            if isinstance(piece, str) and piece:
                                content_parts.append(piece)
            except Exception:
                status = "error"
            finally:
                await resp.aclose()
                if tt == 0 and ct == 0 and content_parts:
                    ct = _estimate_tokens("".join(content_parts))
                    tt = pt + ct
                cost = compute_cost(up, pt, ct)
                await _charge(
                    ctx, endpoint=path, requested_model=requested_model, upstream=up.name, upstream_model=up_model,
                    prompt_tokens=pt, completion_tokens=ct, total_tokens=tt, cost=float(cost), ip=ip,
                    latency_ms=int(latency0 + (time.monotonic() - started) * 1000), request_id=request_id,
                )
                limiter.release(ctx.user_id)

        out = StreamingResponse(gen(), media_type="text/event-stream")
        out.headers["Cache-Control"] = "no-cache"
        out.headers["X-Accel-Buffering"] = "no"
        out.headers["X-Upstream"] = up.name
        out.headers["X-Upstream-Model"] = up_model
        out.headers["X-Request-Id"] = request_id
        return out
    finally:
        if not handed_off:
            limiter.release(ctx.user_id)


# ---------------------------------------------------------------------------
# Anthropic Messages API 兼容层（/v1/messages）
# ---------------------------------------------------------------------------


def _anthropic_to_openai(body: dict) -> dict:
    messages_in = body.get("messages") or []
    out_messages: list[dict] = []
    system = body.get("system")
    if isinstance(system, str) and system.strip():
        out_messages.append({"role": "system", "content": system})
    elif isinstance(system, list):
        text = "\n".join(b.get("text", "") for b in system if isinstance(b, dict) and b.get("type") == "text")
        if text.strip():
            out_messages.append({"role": "system", "content": text})
    for msg in messages_in:
        if not isinstance(msg, dict):
            continue
        role = msg.get("role") or "user"
        content = msg.get("content")
        if isinstance(content, str):
            out_messages.append({"role": role, "content": content})
            continue
        if not isinstance(content, list):
            continue
        parts: list[dict] = []
        texts: list[str] = []
        for block in content:
            if not isinstance(block, dict):
                continue
            btype = block.get("type")
            if btype == "text":
                texts.append(str(block.get("text") or ""))
            elif btype == "image" and isinstance(block.get("source"), dict):
                src = block["source"]
                if src.get("type") == "base64":
                    url = f"data:{src.get('media_type', 'image/png')};base64,{src.get('data', '')}"
                else:
                    url = str(src.get("url") or "")
                if url:
                    parts.append({"type": "image_url", "image_url": {"url": url}})
            elif btype == "tool_use":
                # 把未配对的 tool_use 变成文本说明，保持上下文可读
                texts.append(f"[tool_use {block.get('name')}] {json.dumps(block.get('input') or {}, ensure_ascii=False)}")
            elif btype == "tool_result":
                texts.append(f"[tool_result] {block.get('content')}")
        if parts:
            out_messages.append({"role": role, "content": [{"type": "text", "text": "\n".join(texts)}] + parts if texts else parts})
        else:
            out_messages.append({"role": role, "content": "\n".join(texts)})
    payload: dict[str, Any] = {
        "model": body.get("model"),
        "messages": out_messages,
        "max_tokens": body.get("max_tokens") or 1024,
        "temperature": body.get("temperature"),
        "top_p": body.get("top_p"),
        "stream": bool(body.get("stream")),
    }
    if body.get("stop_sequences"):
        payload["stop"] = body["stop_sequences"]
    tools = body.get("tools")
    if isinstance(tools, list) and tools:
        converted = []
        for t in tools:
            if not isinstance(t, dict):
                continue
            converted.append({
                "type": "function",
                "function": {
                    "name": str(t.get("name") or "tool"),
                    "description": str(t.get("description") or ""),
                    "parameters": t.get("input_schema") or {"type": "object", "properties": {}},
                },
            })
        if converted:
            payload["tools"] = converted
            tc = body.get("tool_choice")
            if isinstance(tc, dict):
                if tc.get("type") == "auto":
                    payload["tool_choice"] = "auto"
                elif tc.get("type") == "any":
                    payload["tool_choice"] = "required"
                elif tc.get("type") == "tool" and tc.get("name"):
                    payload["tool_choice"] = {"type": "function", "function": {"name": tc["name"]}}
    payload = {k: v for k, v in payload.items() if v is not None}
    return payload


def _map_stop_reason(reason: Optional[str], has_tools: bool = False) -> str:
    if has_tools or reason == "tool_calls":
        return "tool_use"
    if reason == "length":
        return "max_tokens"
    if reason == "stop":
        return "end_turn"
    return "end_turn"


def _openai_to_anthropic(data: dict, requested_model: str, request_id: str) -> dict:
    choices = data.get("choices") or []
    choice = choices[0] if choices else {}
    msg = choice.get("message") or {}
    blocks: list[dict] = []
    text = msg.get("content")
    if isinstance(text, str) and text:
        blocks.append({"type": "text", "text": text})
    tool_calls = msg.get("tool_calls") or []
    for tc in tool_calls:
        fn = tc.get("function") or {}
        raw_args = fn.get("arguments") or "{}"
        try:
            args = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
        except Exception:
            args = {"raw": raw_args}
        blocks.append({"type": "tool_use", "id": str(tc.get("id") or "toolu_" + secrets.token_hex(6)), "name": str(fn.get("name") or "tool"), "input": args})
    if not blocks:
        blocks.append({"type": "text", "text": ""})
    p, c, _ = _extract_usage(data)
    return {
        "id": "msg_" + request_id.replace("req_", ""),
        "type": "message",
        "role": "assistant",
        "model": requested_model,
        "content": blocks,
        "stop_reason": _map_stop_reason(choice.get("finish_reason"), bool(tool_calls)),
        "stop_sequence": None,
        "usage": {"input_tokens": p, "output_tokens": c},
    }


def _sse(event: str, data: dict) -> bytes:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n".encode("utf-8")


async def proxy_anthropic_messages(request: Request, authorization: Optional[str], x_api_key: Optional[str]):
    started = time.monotonic()
    ctx = get_proxy_context(authorization, x_api_key)
    raw_body = await request.json()
    if not isinstance(raw_body, dict):
        raise HTTPException(status_code=400, detail="请求体必须是 JSON 对象")
    requested_model = str(raw_body.get("model") or "")
    if not requested_model:
        raise HTTPException(status_code=400, detail="缺少 model")
    _check_allowed(ctx, requested_model)
    openai_body = _anthropic_to_openai(raw_body)
    found = _resolve_candidates(requested_model)
    stream = bool(openai_body.get("stream"))
    ip = _client_ip(request)
    request_id = "req_" + secrets.token_hex(8)
    endpoint = "/messages"

    await limiter.acquire(ctx.user_id)
    handed_off = False
    try:
        if not stream:
            data, up_name, up_model, latency = await _call_sync(ctx, list(found), openai_body, "/chat/completions")
            up = _upstream_by_name(up_name)
            p, c, t = _extract_usage(data)
            cost = compute_cost(up, p, c)
            ok, reason, bal = await _charge(
                ctx, endpoint=endpoint, requested_model=requested_model, upstream=up_name, upstream_model=up_model,
                prompt_tokens=p, completion_tokens=c, total_tokens=t, cost=float(cost), ip=ip,
                latency_ms=int(latency), request_id=request_id,
            )
            if not ok:
                raise HTTPException(status_code=402, detail="Key 额度或账户余额不足" if reason == "key_quota_exceeded" else "额度已用尽")
            out = _openai_to_anthropic(data, requested_model, request_id)
            resp = JSONResponse(content=out)
            resp.headers["X-Balance-Remaining"] = str(bal)
            resp.headers["X-Upstream"] = up_name
            resp.headers["X-Cost"] = str(float(cost))
            resp.headers["X-Request-Id"] = request_id
            return resp

        resp, up, up_model, latency0 = await _open_stream(ctx, list(found), openai_body, "/chat/completions")
        handed_off = True

        async def gen() -> AsyncIterator[bytes]:
            buffer = ""
            pt = ct = tt = 0
            content_parts: list[str] = []
            sent_start = False
            sent_block = False
            finish_reason: Optional[str] = None
            msg_id = "msg_" + request_id.replace("req_", "")

            def start_events():
                return [
                    _sse("message_start", {"type": "message_start", "message": {
                        "id": msg_id, "type": "message", "role": "assistant", "model": requested_model,
                        "content": [], "stop_reason": None, "stop_sequence": None,
                        "usage": {"input_tokens": pt, "output_tokens": 0},
                    }}),
                    _sse("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
                ]

            try:
                async for chunk in resp.aiter_bytes():
                    if not chunk:
                        continue
                    buffer += chunk.decode("utf-8", "ignore")
                    lines = buffer.split("\n")
                    buffer = lines.pop()
                    for line in lines:
                        line = line.strip()
                        if not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if not raw or raw == "[DONE]":
                            continue
                        try:
                            obj = json.loads(raw)
                        except json.JSONDecodeError:
                            continue
                        if obj.get("usage"):
                            pt, ct, tt = _extract_usage(obj)
                        for ch in obj.get("choices") or []:
                            if ch.get("finish_reason"):
                                finish_reason = ch.get("finish_reason")
                            delta = ch.get("delta") or {}
                            piece = delta.get("content")
                            if isinstance(piece, str) and piece:
                                content_parts.append(piece)
                                if not sent_start:
                                    sent_start = True
                                    for ev in start_events():
                                        yield ev
                                    sent_block = True
                                yield _sse("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": piece}})
                if not sent_start:
                    sent_start = True
                    for ev in start_events():
                        yield ev
                    sent_block = True
                if sent_block:
                    yield _sse("content_block_stop", {"type": "content_block_stop", "index": 0})
                if tt == 0 and ct == 0 and content_parts:
                    ct = _estimate_tokens("".join(content_parts))
                    tt = pt + ct
                yield _sse("message_delta", {"type": "message_delta", "delta": {"stop_reason": _map_stop_reason(finish_reason), "stop_sequence": None}, "usage": {"output_tokens": ct}})
                yield _sse("message_stop", {"type": "message_stop"})
            finally:
                await resp.aclose()
                cost = compute_cost(up, pt, ct)
                await _charge(
                    ctx, endpoint=endpoint, requested_model=requested_model, upstream=up.name, upstream_model=up_model,
                    prompt_tokens=pt, completion_tokens=ct, total_tokens=tt or (pt + ct), cost=float(cost), ip=ip,
                    latency_ms=int(latency0 + (time.monotonic() - started) * 1000), request_id=request_id,
                )
                limiter.release(ctx.user_id)

        out = StreamingResponse(gen(), media_type="text/event-stream")
        out.headers["Cache-Control"] = "no-cache"
        out.headers["X-Accel-Buffering"] = "no"
        out.headers["X-Upstream"] = up.name
        out.headers["X-Request-Id"] = request_id
        return out
    finally:
        if not handed_off:
            limiter.release(ctx.user_id)