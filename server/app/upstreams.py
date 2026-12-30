"""多上游注册表：统一管理第三方 API Key 与本地 DSH 网关，按模型别名路由。"""

from dataclasses import dataclass, field
from decimal import Decimal
from typing import Dict, List, Optional

import httpx

from app.config import settings


@dataclass
class Upstream:
    name: str
    base_url: str
    api_key: str
    enabled: bool = True
    supports_reasoning: bool = False
    supports_stream_usage: bool = True
    price_in: float = 0.0    # 元 / 1K tokens
    price_out: float = 0.0   # 元 / 1K tokens
    models: List[str] = field(default_factory=list)
    models_fetched_at: float = 0.0
    models_static: bool = False  # True = models 是人工验证的白名单，不做联网全量同步
    last_error: str = ""

    def endpoint(self, path: str) -> str:
        """把 base_url 归一后拼路径，避免出现 /v1/v1。"""
        base = self.base_url.rstrip("/")
        if base.endswith("/v1") or base.endswith("/v4"):
            return f"{base}{path}"
        return f"{base}/v1{path}"

    def headers(self) -> Dict[str, str]:
        h = {"Content-Type": "application/json"}
        if self.api_key:
            h["Authorization"] = f"Bearer {self.api_key}"
        return h


def _build_registry() -> Dict[str, Upstream]:
    reg: Dict[str, Upstream] = {}

    def add(up: Upstream):
        if up.api_key or up.name == "dsh":
            reg[up.name] = up

    add(
        Upstream(
            name="nvidia",
            base_url=settings.NVIDIA_BASE_URL,
            api_key=settings.NVIDIA_API_KEY,
            enabled=settings.NVIDIA_ENABLED,
            supports_reasoning=settings.NVIDIA_SUPPORTS_REASONING,
            supports_stream_usage=settings.NVIDIA_SUPPORTS_STREAM_USAGE,
            price_in=settings.DEFAULT_PRICE_IN,
            price_out=settings.DEFAULT_PRICE_OUT,
        )
    )
    add(
        Upstream(
            name="dsh",
            base_url=settings.DSH_BASE_URL,
            api_key=settings.DSH_API_KEY,
            enabled=settings.DSH_ENABLED,
            supports_reasoning=settings.DSH_SUPPORTS_REASONING,
            supports_stream_usage=settings.DSH_SUPPORTS_STREAM_USAGE,
            price_in=settings.DEFAULT_PRICE_IN,
            price_out=settings.DEFAULT_PRICE_OUT,
        )
    )
    add(
        Upstream(
            name="deepseek",
            base_url=settings.DEEPSEEK_BASE_URL,
            api_key=settings.DEEPSEEK_API_KEY,
            enabled=settings.DEEPSEEK_ENABLED,
            supports_reasoning=settings.DEEPSEEK_SUPPORTS_REASONING,
            supports_stream_usage=settings.DEEPSEEK_SUPPORTS_STREAM_USAGE,
            price_in=settings.DEFAULT_PRICE_IN,
            price_out=settings.DEFAULT_PRICE_OUT,
        )
    )
    add(
        Upstream(
            name="zhipu",
            base_url=settings.ZHIPU_BASE_URL,
            api_key=settings.ZHIPU_API_KEY,
            enabled=settings.ZHIPU_ENABLED,
            supports_reasoning=settings.ZHIPU_SUPPORTS_REASONING,
            supports_stream_usage=settings.ZHIPU_SUPPORTS_STREAM_USAGE,
            price_in=settings.DEFAULT_PRICE_IN,
            price_out=settings.DEFAULT_PRICE_OUT,
        )
    )
    add(
        Upstream(
            name="qwen",
            base_url=settings.QWEN_BASE_URL,
            api_key=settings.QWEN_API_KEY,
            enabled=settings.QWEN_ENABLED,
            supports_reasoning=settings.QWEN_SUPPORTS_REASONING,
            supports_stream_usage=settings.QWEN_SUPPORTS_STREAM_USAGE,
            price_in=settings.DEFAULT_PRICE_IN,
            price_out=settings.DEFAULT_PRICE_OUT,
        )
    )

    add(
        Upstream(
            name="amd",
            base_url=settings.AMD_BASE_URL,
            api_key=settings.AMD_API_KEY,
            enabled=settings.AMD_ENABLED,
            supports_reasoning=settings.AMD_SUPPORTS_REASONING,
            supports_stream_usage=settings.AMD_SUPPORTS_STREAM_USAGE,
            price_in=settings.DEFAULT_PRICE_IN,
            price_out=settings.DEFAULT_PRICE_OUT,
            # 白名单实测模型：跳过全量同步，直接用这份验证过的清单
            models=[m.strip() for m in settings.AMD_MODELS.split(",") if m.strip()],
            models_fetched_at=1.0,
            models_static=True,
        )
    )

    for item in settings.extra_upstreams:
        name = item.get("name")
        if not name:
            continue
        add(
            Upstream(
                name=name,
                base_url=item.get("base_url", ""),
                api_key=item.get("api_key", ""),
                enabled=item.get("enabled", True),
                supports_reasoning=item.get("supports_reasoning", False),
                supports_stream_usage=item.get("supports_stream_usage", True),
                price_in=item.get("price_in", settings.DEFAULT_PRICE_IN),
                price_out=item.get("price_out", settings.DEFAULT_PRICE_OUT),
            )
        )

    return reg


registry: Dict[str, Upstream] = _build_registry()


def get_upstream(name: str) -> Optional[Upstream]:
    up = registry.get(name)
    if up and up.enabled:
        return up
    return None


def enabled_upstreams() -> List[Upstream]:
    return [u for u in registry.values() if u.enabled]


def resolve_alias(model: str) -> tuple[Optional[str], str]:
    """返回 (上游名, 上游模型 ID)。别名未命中时按原始 model 透传，上游名为空。"""
    target = settings.aliases.get(model)
    if not target:
        return None, model
    if "@" in target:
        provider, upstream_model = target.split("@", 1)
        if provider in registry:
            return provider, upstream_model
    return None, target


def alias_health() -> Dict[str, Dict[str, str]]:
    """校验每个品牌别名的目标模型在上游模型表里是否仍然存在。

    返回 alias -> {"upstream", "model", "status"}：
      ok          目标模型存在
      fallback    目标模型已下线，已降级到同上游的替代模型
      missing     目标模型不存在且该上游无可用替代
      unknown     该上游尚未拉取到模型表（首次启动或上游不可达）
    """
    out: Dict[str, Dict[str, str]] = {}
    for alias, target in settings.aliases.items():
        provider, upstream_model = resolve_alias(alias)
        up = registry.get(provider) if provider else None
        if up is None:
            out[alias] = {
                "upstream": provider or "auto",
                "model": upstream_model,
                "status": "missing",
            }
            continue
        if not up.models:
            out[alias] = {
                "upstream": up.name,
                "model": upstream_model,
                "status": "unknown",
            }
            continue
        if upstream_model in up.models:
            out[alias] = {
                "upstream": up.name,
                "model": upstream_model,
                "status": "ok",
            }
            continue

        replacement = _pick_replacement(up, upstream_model)
        out[alias] = {
            "upstream": up.name,
            "model": replacement or upstream_model,
            "status": "fallback" if replacement else "missing",
        }
    return out


def _pick_replacement(up: Upstream, wanted: str) -> Optional[str]:
    """目标模型下线时，在同一上游里按名字相似度挑一个替代模型。

    只接受同族替代（家族 token 命中且得分达标），避免跨厂商误配：
    比如 mistral 大模型没了，不能拿 starcoder 顶。
    """
    if not up.models:
        return None
    if not settings.FALLBACK_ON_MODEL_MISS:
        return None

    stem = wanted.split("/")[-1].lower()
    tokens = [t for t in stem.replace("_", "-").split("-") if t]
    family = tokens[0] if tokens else ""

    best = None
    best_score = 0.0
    for mid in up.models:
        low = mid.lower()
        # 同家族前缀是硬条件
        if family and not low.startswith(family):
            continue
        score = 0.0
        for t in tokens:
            if t in low:
                score += 1.0
        if score > best_score:
            best_score = score
            best = mid
    if best and best_score >= 2.0:
        return best
    return None


def effective_target(alias: str) -> tuple[Optional[str], str]:
    """解析别名的实际落点：若目标模型已下线，用降级后的替代模型。"""
    provider, upstream_model = resolve_alias(alias)
    if not provider:
        return provider, upstream_model
    up = registry.get(provider)
    if up is None or not up.models or upstream_model in up.models:
        return provider, upstream_model
    replacement = _pick_replacement(up, upstream_model)
    if replacement:
        return provider, replacement
    return provider, upstream_model


def candidate_upstreams(provider: Optional[str]) -> List[Upstream]:
    """给出可尝试的上游顺序：指定 provider 优先，然后是其他有 Key 的启用上游。"""
    ups = enabled_upstreams()
    ordered: List[Upstream] = []
    if provider:
        up = registry.get(provider)
        if up and up.enabled:
            ordered.append(up)
    for up in ups:
        if up.name == provider:
            continue
        if up.api_key or up.name == "dsh":
            ordered.append(up)
    return ordered


def _allowlist():
    """模型筛选名单（逗号分隔，支持 * 通配）；空 = 不过滤。"""
    import fnmatch
    raw = (getattr(settings, "MODEL_ALLOWLIST", "") or "").strip()
    if not raw:
        return None
    return [p.strip() for p in raw.split(",") if p.strip()]


def _in_allowlist(mid: str) -> bool:
    import fnmatch
    pats = _allowlist()
    if pats is None:
        return True
    return any(fnmatch.fnmatch(mid, p) for p in pats)


async def fetch_models(upstream: Upstream) -> List[str]:
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                upstream.endpoint("/models"), headers=upstream.headers()
            )
            if resp.status_code != 200:
                upstream.last_error = f"HTTP {resp.status_code}"
                return upstream.models
            data = resp.json()
            ids = []
            for m in data.get("data", []) or []:
                mid = m.get("id")
                if mid and _in_allowlist(mid):
                    ids.append(mid)
            upstream.models = ids
            upstream.last_error = ""
            return ids
    except Exception as exc:  # 上游不可达时保留旧列表
        upstream.last_error = str(exc)
        return upstream.models


async def sync_all_models() -> Dict[str, List[str]]:
    result: Dict[str, List[str]] = {}
    for up in enabled_upstreams():
        if not up.api_key and up.name != "dsh":
            continue
        # 人工验证白名单的上游不做联网全量同步
        if up.models_static:
            result[up.name] = list(up.models)
            continue
        result[up.name] = await fetch_models(up)
    return result


def compute_cost(upstream: Upstream, prompt_tokens: int, completion_tokens: int) -> Decimal:
    from app.runtime import get_runtime

    rt = get_runtime()
    price_in = rt.get("price_in", upstream.price_in)
    price_out = rt.get("price_out", upstream.price_out)
    cost = (
        Decimal(prompt_tokens) / Decimal(1000) * Decimal(str(price_in))
        + Decimal(completion_tokens) / Decimal(1000) * Decimal(str(price_out))
    )
    min_charge = Decimal(str(rt.get("min_charge", 0.001)))
    return max(cost, min_charge).quantize(Decimal("0.000001"))


def infer_provider(model: str) -> Optional[str]:
    """裸模型名（未命中别名）时按各上游模型表推断归属，避免把模型盲发给第一个上游。"""
    for up in enabled_upstreams():
        if not (up.api_key or up.name == "dsh"):
            continue
        if model in up.models:
            return up.name
    return None


def _sync_model_meta() -> dict:
    try:
        return __import__("app.runtime", fromlist=["get_runtime"]).get_runtime()
    except Exception:
        return {}


def model_tags(alias: str, upstream_model: str = "") -> List[str]:
    s = (alias + " " + upstream_model).lower()
    tags: List[str] = []
    if any(k in s for k in ("reason", "thinking", "o3", "opus", "r1", "ultra")):
        tags.append("reasoning")
    if any(k in s for k in ("vl", "vision", "minicpm-v", "gemini", "omni", "super-vl")):
        tags.append("vision")
    if any(k in s for k in ("coder", "code", "laguna")):
        tags.append("coding")
    if any(k in s for k in ("flash", "mini", "nano", "lightning", "air", "bolt", "e4b", "4b")):
        tags.append("fast")
    if not tags:
        tags.append("general")
    return tags


def _pretty_name(alias: str) -> str:
    if alias.startswith("xkb-"):
        alias = alias[4:]
    return " ".join(part.upper() if len(part) <= 3 else part.capitalize() for part in alias.split("-"))


def model_catalog() -> List[dict]:
    """品牌模型市场目录（带能力标签、线路、价格与可用状态）。"""
    from app.runtime import get_runtime

    rt = get_runtime()
    price_in = float(rt.get("price_in", 0.0))
    price_out = float(rt.get("price_out", 0.0))
    health = alias_health()
    probes = {}
    try:
        from app.probe import probe_results

        probes = probe_results()
    except Exception:
        pass
    out: List[dict] = []
    for alias, target in settings.aliases.items():
        provider, actual = effective_target(alias)
        up = registry.get(provider) if provider else None
        h = health.get(alias, {})
        p = probes.get(alias) or {}
        if p.get("ok") == "false" or h.get("status") in ("missing", "unreachable"):
            status = "unavailable"
        elif h.get("status") == "fallback":
            status = "degraded"
        else:
            status = "available"
        desc_bits = ["品牌路由模型"]
        if h.get("status") == "fallback":
            desc_bits.append("目标模型已下线，自动降级到同族可用模型")
        out.append(
            {
                "id": alias,
                "name": _pretty_name(alias),
                "object": "model",
                "owned_by": str(provider or "auto"),
                "provider": str(provider or "auto"),
                "provider_label": {"nvidia": "NVIDIA", "amd": "AMD Radeon", "dsh": "DSH 本机", "deepseek": "DeepSeek", "zhipu": "智谱", "qwen": "通义千问", "openrouter": "OpenRouter"}.get(str(provider), str(provider or "")),
                "upstream_model": actual,
                "original_model": target,
                "tags": model_tags(alias, actual),
                "status": status,
                "is_alias": True,
                "price_in": price_in,
                "price_out": price_out,
                "description": " · ".join(desc_bits),
                "capabilities": {"chat": True, "stream": bool(up and up.api_key or provider == "dsh"), "reasoning": bool(up and up.supports_reasoning), "vision": "vision" in model_tags(alias, actual)},
            }
        )
    return out


def alias_table() -> Dict[str, Dict[str, str]]:
    """别名 -> {"upstream": name, "model": upstream_model}，供前端展示。"""
    out = {}
    for alias, target in settings.aliases.items():
        provider, upstream_model = resolve_alias(alias)
        out[alias] = {
            "upstream": provider or "auto",
            "model": upstream_model,
        }
    return out
