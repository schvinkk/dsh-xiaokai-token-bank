"""轻量级会话令牌（不依赖额外 JWT 库）。

登录后签发 `xkb_sess_*` 访问令牌用于账户接口与工作台，和用户创建的 API Key
彻底分离：登录/退出不会轮换或失效任何 API Key。

令牌格式：xkb_sess_<base64url(payload)>.<hmac_sha256(payload, SECRET_KEY)>
Payload 内含 uid、exp 以及当前密码哈希指纹 `pw`；修改密码后旧会话自动失效。
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any, Dict, Optional

from app.config import settings

SESSION_PREFIX = "xkb_sess_"
DEFAULT_TTL_SECONDS = 7 * 24 * 3600


def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64d(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _sign(payload_b64: str) -> str:
    key = settings.SECRET_KEY.encode("utf-8")
    return hmac.new(key, payload_b64.encode("ascii"), hashlib.sha256).hexdigest()[:32]


def password_fingerprint(password_hash: str) -> str:
    return hashlib.sha256((password_hash or "").encode("utf-8")).hexdigest()[:12]


def make_referral_code(user_id: int) -> str:
    uid = str(int(user_id))
    sig = hmac.new(settings.SECRET_KEY.encode("utf-8"), f"ref:{uid}".encode("ascii"), hashlib.sha256).hexdigest()[:6].upper()
    return f"XK{uid}-{sig}"


def parse_referral_code(code: str) -> Optional[int]:
    text = (code or "").strip().upper()
    if not text.startswith("XK") or "-" not in text:
        return None
    uid_part, sig = text[2:].split("-", 1)
    if not uid_part.isdigit():
        return None
    try:
        uid = int(uid_part)
    except ValueError:
        return None
    expected = make_referral_code(uid).split("-", 1)[1]
    if not hmac.compare_digest(sig, expected):
        return None
    return uid


def issue_session_token(user_id: int, username: str, password_hash: str, ttl_seconds: int = DEFAULT_TTL_SECONDS) -> str:
    now = int(time.time())
    payload: Dict[str, Any] = {
        "uid": int(user_id),
        "usr": username,
        "pw": password_fingerprint(password_hash),
        "iat": now,
        "exp": now + int(ttl_seconds),
        "jti": secrets.token_hex(6),
    }
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    payload_b64 = _b64e(raw)
    return f"{SESSION_PREFIX}{payload_b64}.{_sign(payload_b64)}"


def verify_session_token(token: str) -> Optional[Dict[str, Any]]:
    if not token or not token.startswith(SESSION_PREFIX):
        return None
    rest = token[len(SESSION_PREFIX):]
    if "." not in rest:
        return None
    payload_b64, sig = rest.split(".", 1)
    if not hmac.compare_digest(sig, _sign(payload_b64)):
        return None
    try:
        payload = json.loads(_b64d(payload_b64).decode("utf-8"))
    except Exception:
        return None
    if not isinstance(payload, dict) or int(payload.get("exp") or 0) <= int(time.time()):
        return None
    return payload


def is_session_token(token: str) -> bool:
    return bool(token and token.startswith(SESSION_PREFIX))
