"""上游转发：多上游路由、流式透传、按 token 计费扣余额。

流式计费修复：StreamingResponse 的生成器在端点返回之后才被消费，
此时外层 db 会话已 close、ORM 对象已 detach。因此流式路径只捕获
标量 id，计费时另开会话，避免 DetachedInstanceError / 会话已关闭。
"""

import asyncio
import json
from datetime import datetime
from typing import Optional, Tuple

import httpx
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

from app.config import settings
from app.credits import deduct_balance
from app.database import SessionLocal
from app.auth import verify_api_key
from app.models import ApiKey, UsageLog, User
from app.ratelimit import limiter
from app.upstreams import (
    Upstream,
    candidate_upstreams,
    compute_cost,
    effective_target,
    resolve_alias,
)

client = httpx.AsyncClient(
    timeout=httpx.Timeout(settings.UPSTREAM_TIMEOUT_SECONDS, connect=30.0)
)


def _client_ip(request: Request) -> Optional[str]:
    """真实客户端 IP：Cloudflare > X-Forwarded-For > 直连 peer。"""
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
    """上游临时故障，可以换一个上游重试。"""

    def __init__(self, detail):
        super().__init__(detail)
        self.detail = detail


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
    p = int(usage.get("prompt_tokens") or 0)
    c = int(usage.get("completion_tokens") or 0)
    t = int(usage.get("total_tokens") or (p + c))
    return p, c, t


def _normalize_message(data: dict) -> dict:
    """部分上游（推理型）content 为 null，只给 reasoning_content。

    对外统一成 content 有值，客户端不用两套字段。
    """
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
    """上游不回 usage 时的粗估：CJK 约 1.5 字符/token，英文约 4 字符/token。

    取 2 字符/token 作为折中，仅用于计费兜底，误差可接受。
    """
    if not text:
        return 0
    return max(1, len(text) // 2)


async def proxy_chat_completions(
    request: Request, authorization: Optional[str], x_api_key: Optional[str]
):
    api_key = authorization or x_api_key
    if not api_key:
        raise HTTPException(status_code=401, detail="Missing API key")
    if api_key.startswith("Bearer "):
        api_key = api_key[7:]

    db = SessionLocal()
    try:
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
        if user.balance <= 0:
            raise HTTPException(
                status_code=402,
                detail="额度已用尽，请每日签到获取额度后再试",
            )

        # 捕获标量 id：流式生成器在外层会话关闭后才消费，不能引用 ORM 对象
        user_id = key.user_id
        key_id = key.id

        body = await request.json()
        requested_model = body.get("model") or ""
        provider, upstream_model = effective_target(requested_model)
        if not provider:
            provider, upstream_model = resolve_alias(requested_model)

        path = body.pop("_path", "/chat/completions")
        stream = bool(body.get("stream"))

        candidates = candidate_upstreams(provider)
        if not candidates:
            raise HTTPException(status_code=503, detail="No upstream available")
        if not settings.UPSTREAM_FAILOVER:
            candidates = candidates[:1]

        attempts = min(settings.MAX_UPSTREAM_ATTEMPTS, len(candidates))
        last_error = None

        ip = _client_ip(request)

        # 并发限流：拿到名额才继续；流式把释放责任交给生成器
        await limiter.acquire(user_id)
        handed_off = False
        try:
            for idx, up in enumerate(candidates[:attempts]):
                payload = _prepare_body(body, up)
                payload["model"] = upstream_model
                url = up.endpoint(path)

                try:
                    if stream:
                        response = await _stream_response(
                            user_id, key_id, up, url, payload, path,
                            upstream_model, requested_model, ip,
                        )
                        handed_off = True
                        return response
                    return await _sync_response(
                        db, user_id, key_id, up, url, payload, path,
                        upstream_model, requested_model, ip,
                    )
                except _UpstreamRetryable as exc:
                    last_error = exc.detail
                    if idx < attempts - 1:
                        await asyncio.sleep(settings.RETRY_BACKOFF_SECONDS * (idx + 1))
                        continue
                    raise HTTPException(status_code=502, detail=last_error)
        finally:
            if not handed_off:
                limiter.release(user_id)
    finally:
        db.close()


async def _sync_response(
    db, user_id: int, key_id: int, up: Upstream, url: str, payload: dict,
    path: str, upstream_model: str, alias: str, ip: Optional[str],
):
    try:
        resp = await client.post(url, json=payload, headers=up.headers())
    except (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError) as exc:
        raise _UpstreamRetryable(f"Upstream unreachable: {exc}")
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Upstream unreachable: {exc}")

    try:
        data = resp.json()
    except json.JSONDecodeError:
        raise _UpstreamRetryable("Upstream returned non-JSON response")

    if resp.status_code >= 400:
        # 429/5xx 视为上游临时故障，可降级重试；4xx 其它情况直接透传
        if resp.status_code == 429 or resp.status_code >= 500:
            raise _UpstreamRetryable(
                {"upstream": up.name, "status": resp.status_code, "error": data}
            )
        raise HTTPException(
            status_code=resp.status_code,
            detail={"upstream": up.name, "error": data},
        )

    data = _normalize_message(data)

    p, c, t = _extract_usage(data)
    cost = compute_cost(up, p, c)

    if not deduct_balance(db, user_id, cost):
        db.rollback()
        raise HTTPException(status_code=402, detail="额度已用尽")

    db.add(
        UsageLog(
            user_id=user_id,
            api_key_id=key_id,
            model=upstream_model,
            endpoint=path,
            alias=alias,
            upstream=up.name,
            prompt_tokens=p,
            completion_tokens=c,
            total_tokens=t,
            cost=cost,
            ip_address=ip,
        )
    )
    db.commit()

    fresh = db.query(User).filter(User.id == user_id).first()
    result = JSONResponse(content=data, status_code=resp.status_code)
    result.headers["X-Balance-Remaining"] = str(float(fresh.balance) if fresh else 0)
    result.headers["X-Upstream"] = up.name
    result.headers["X-Upstream-Model"] = upstream_model
    result.headers["X-Cost"] = str(float(cost))
    return result


async def _stream_response(
    user_id: int, key_id: int, up: Upstream, url: str, payload: dict,
    path: str, upstream_model: str, alias: str, ip: Optional[str],
):
    usage_acc = {"prompt": 0, "completion": 0, "total": 0}
    content_acc: list[str] = []

    async def gen():
        try:
            async with client.stream(
                "POST", url, json=payload, headers=up.headers()
            ) as resp:
                if resp.status_code >= 400:
                    detail = (await resp.aread()).decode("utf-8", "replace")
                    yield f"data: {json.dumps({'error': {'message': detail, 'upstream': up.name}})}\n\n"
                    yield "data: [DONE]\n\n"
                    return
                async for chunk in resp.aiter_bytes():
                    if chunk:
                        yield chunk
                    # 抓取流末尾的 usage，同时累计 content 用于兜底估算
                    try:
                        text = chunk.decode("utf-8", "ignore")
                    except Exception:
                        text = ""
                    for line in text.splitlines():
                        if not line.startswith("data: ") or "[DONE]" in line:
                            continue
                        try:
                            obj = json.loads(line[6:])
                        except json.JSONDecodeError:
                            continue
                        if "usage" in obj and obj["usage"]:
                            p, c, t = _extract_usage(obj)
                            usage_acc["prompt"] = p
                            usage_acc["completion"] = c
                            usage_acc["total"] = t
                        for choice in obj.get("choices") or []:
                            delta = choice.get("delta") or {}
                            piece = delta.get("content")
                            if isinstance(piece, str) and piece:
                                content_acc.append(piece)
        finally:
            p = usage_acc["prompt"]
            c = usage_acc["completion"]
            t = usage_acc["total"] or (p + c)
            # 上游不回 usage 时用内容长度兜底估算，避免漏计费
            if t == 0 and content_acc:
                c = _estimate_tokens("".join(content_acc))
                t = c
            cost = compute_cost(up, p, c)
            # 另开会话计费：外层会话在生成器消费前已关闭
            bill_db = SessionLocal()
            try:
                if not deduct_balance(bill_db, user_id, cost):
                    bill_db.rollback()
                else:
                    bill_db.add(
                        UsageLog(
                            user_id=user_id,
                            api_key_id=key_id,
                            model=upstream_model,
                            endpoint=path,
                            alias=alias,
                            upstream=up.name,
                            prompt_tokens=p,
                            completion_tokens=c,
                            total_tokens=t,
                            cost=cost,
                            ip_address=ip,
                        )
                    )
                    bill_db.commit()
            except Exception:
                bill_db.rollback()
            finally:
                bill_db.close()
                limiter.release(user_id)

    return StreamingResponse(gen(), media_type="text/event-stream")