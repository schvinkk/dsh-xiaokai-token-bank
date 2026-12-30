"""运行时可调设置（管理员可改价、改公告、改签到额度），持久化在 llm_settings 表。"""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Dict

from app.config import BRAND, settings

# key -> (default, 类型, 说明)
SPEC: Dict[str, tuple] = {
    "relay_name": ("小K 模型中转站", "str", "站名"),
    "tagline": ("一个 Key，调用 NVIDIA / AMD / 本机 DSH 全部模型", "str", "副标题"),
    "announcement": ("", "str", "首页公告（留空不显示）"),
    "price_in": (settings.DEFAULT_PRICE_IN, "float", "输入价格 元/千 Token"),
    "price_out": (settings.DEFAULT_PRICE_OUT, "float", "输出价格 元/千 Token"),
    "min_charge": (settings.MIN_CHARGE, "float", "单次最低扣费"),
    "daily_checkin_amount": (settings.DAILY_CHECKIN_AMOUNT, "float", "每日签到额度"),
    "new_user_bonus": (settings.NEW_USER_BONUS, "float", "新用户注册赠送"),
    "invite_bonus": (settings.INVITE_BONUS, "float", "邀请好友奖励（双方各得）"),
    "registration_enabled": (True, "bool", "是否开放新用户注册"),
    "terms": (settings.TERMS_TEXT, "str", "服务条款"),
}

_cache: Dict[str, Any] | None = None


def _parse(value: str, kind: str, default: Any) -> Any:
    try:
        if kind == "float":
            return float(value)
        if kind == "int":
            return int(value)
        if kind == "bool":
            return str(value).lower() in ("1", "true", "yes", "on")
        if kind == "json":
            return json.loads(value)
    except Exception:
        return default
    return value


def load_runtime(db) -> Dict[str, Any]:
    global _cache
    out: Dict[str, Any] = {k: v[0] for k, v in SPEC.items()}
    try:
        from app.models import SystemSetting

        for row in db.query(SystemSetting).all():
            if row.key in SPEC:
                default, kind, _ = SPEC[row.key]
                out[row.key] = _parse(row.value, kind, default)
    except Exception:
        pass
    _cache = out
    return out


def get_runtime() -> Dict[str, Any]:
    global _cache
    if _cache is None:
        _cache = {k: v[0] for k, v in SPEC.items()}
    return _cache


def reset_runtime() -> None:
    global _cache
    _cache = None


def update_runtime(db, updates: Dict[str, Any]) -> Dict[str, Any]:
    from app.models import SystemSetting

    for key, value in updates.items():
        if key not in SPEC:
            continue
        default, kind, _ = SPEC[key]
        if kind == "float":
            try:
                value = round(float(value), 6)
            except (TypeError, ValueError):
                continue
            if value < 0:
                continue
        text = json.dumps(value, ensure_ascii=False) if kind == "json" else str(value)
        row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if row:
            row.value = text
            row.updated_at = datetime.utcnow()
        else:
            db.add(SystemSetting(key=key, value=text))
    db.commit()
    return load_runtime(db)


def public_meta() -> Dict[str, Any]:
    rt = get_runtime()
    return {
        "brand": BRAND,
        "name": rt["relay_name"],
        "tagline": rt["tagline"],
        "announcement": rt["announcement"],
        "terms": rt["terms"],
        "daily_checkin_amount": float(rt["daily_checkin_amount"]),
        "new_user_bonus": float(rt["new_user_bonus"]),
        "invite_bonus": float(rt.get("invite_bonus", 0)),
        "registration_enabled": bool(rt.get("registration_enabled", True)),
        "price_in": float(rt["price_in"]),
        "price_out": float(rt["price_out"]),
        "min_charge": float(rt["min_charge"]),
    }