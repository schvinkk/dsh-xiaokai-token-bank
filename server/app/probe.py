"""别名可用性探测：真实发一次最小请求，把上游列表里存在但实际调不通的模型剔除。

NVIDIA 这类聚合平台，/models 会列出一些没有可调用后端的模型（调用返回
404 Function not found），也有后端已下线但列表未刷新的。只看列表不够，
必须真打一发。
"""

import asyncio
from typing import Dict, List, Tuple

import httpx

from app.config import settings
from app.upstreams import Upstream, effective_target, registry

_probe_results: Dict[str, Dict[str, str]] = {}


async def _probe_one(
    client: httpx.AsyncClient, up: Upstream, model: str
) -> Tuple[bool, str]:
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "hi"}],
        "max_tokens": 1,
        "stream": False,
    }
    url = up.endpoint("/chat/completions")
    try:
        resp = await client.post(url, json=payload, headers=up.headers())
    except Exception as exc:
        return False, f"{type(exc).__name__}: {exc}"[:160]

    if resp.status_code == 200:
        return True, ""
    body = resp.text[:200]
    return False, f"HTTP {resp.status_code}: {body}"


async def probe_aliases(aliases: List[str] | None = None) -> Dict[str, Dict[str, str]]:
    """并发探测每个品牌别名，返回 alias -> {"ok", "reason"}。"""
    targets = aliases if aliases is not None else list(settings.aliases.keys())
    timeout = httpx.Timeout(settings.PROBE_TIMEOUT_SECONDS, connect=10.0)

    async with httpx.AsyncClient(timeout=timeout) as client:
        # 先按上游分组，同一上游的模型串行探测，避免触发限流
        groups: Dict[str, List[Tuple[str, str]]] = {}
        for alias in targets:
            provider, model = effective_target(alias)
            up = registry.get(provider) if provider else None
            if up is None:
                _probe_results[alias] = {
                    "ok": "false",
                    "reason": f"上游 {provider or 'auto'} 不可用",
                }
                continue
            groups.setdefault(up.name, []).append((alias, model))

        async def run_group(up_name: str, items: List[Tuple[str, str]]):
            up = registry[up_name]
            for alias, model in items:
                ok, reason = await _probe_one(client, up, model)
                _probe_results[alias] = {
                    "ok": "true" if ok else "false",
                    "reason": reason,
                }

        await asyncio.gather(
            *(run_group(name, items) for name, items in groups.items())
        )

    return dict(_probe_results)


def probe_results() -> Dict[str, Dict[str, str]]:
    return dict(_probe_results)


def usable_aliases() -> List[str]:
    """探测通过的别名列表。未探测过的别名视为可用（不阻塞首次启动）。"""
    out = []
    for alias in settings.aliases:
        res = _probe_results.get(alias)
        if res is None or res.get("ok") == "true":
            out.append(alias)
    return out
