import asyncio
import csv
import io
import json
import secrets
import time
from datetime import datetime, timedelta
from pathlib import Path
from decimal import Decimal
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, or_, update
from sqlalchemy.orm import Session

from app.auth import (
    authenticate_user,
    create_user,
    generate_api_key,
    get_user_by_email,
    get_user_by_username,
    hash_password,
    verify_api_key,
    verify_password,
)
from app.config import BRAND, settings
from app.credits import add_balance, can_signin_today, get_user_balance, signin, signin_stats
from app.database import SessionLocal, get_db, init_db
from app.models import ApiKey, RedeemCode, Referral, SignInLog, Transaction, UsageLog, User
from app.proxy import (
    _extract_bearer,
    get_proxy_context,
    proxy_anthropic_messages,
    proxy_chat_completions,
)
from app.probe import probe_aliases, probe_results, usable_aliases
from app.ratelimit import configure as configure_ratelimit
from app.ratelimit import limiter
from app.runtime import get_runtime, load_runtime, public_meta, update_runtime
from app.schemas import (
    AdminBalanceAdjust,
    AdminStatusUpdate,
    ApiKeyOut,
    BalanceOut,
    KeyCreate,
    KeyPatch,
    PasswordChange,
    ProfileUpdate,
    RedeemCodeBatchCreate,
    RedeemCodeCreate,
    RedeemRequest,
    SignInOut,
    TokenOut,
    TransactionOut,
    UpstreamOut,
    UsageOut,
    UserLogin,
    UserOut,
    UserRegister,
)
from app.sessions import (
    DEFAULT_TTL_SECONDS,
    issue_session_token,
    make_referral_code,
    parse_referral_code,
    password_fingerprint,
    verify_session_token,
)
from app.upstreams import (
    alias_health,
    alias_table,
    compute_cost,
    effective_target,
    enabled_upstreams,
    model_catalog,
    registry,
    resolve_alias,
    sync_all_models,
)

APP_VERSION = "2.0.2"

app = FastAPI(
    title="XiaoK Token Bank",
    description="小K 模型中转站：OpenAI / Anthropic 兼容接口，多上游路由与按 Token 计费。",
    version=APP_VERSION,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    # 浏览器规范：allow_origins=["*"] 时不允许携带凭证；仅显式列出来源时才开启 Cookie/Authorization 凭证模式
    allow_credentials="*" not in settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-Id", "X-Upstream", "X-Upstream-Model", "X-Cost", "X-Balance-Remaining"],
)

router = APIRouter(prefix=settings.API_PREFIX)


@app.on_event("startup")
async def startup():
    init_db()
    db = SessionLocal()
    try:
        load_runtime(db)
    finally:
        db.close()
    configure_ratelimit(settings.RATE_LIMIT_PER_MIN, settings.MAX_CONCURRENT_PER_USER)
    if settings.AUTO_SYNC_MODELS:
        try:
            await sync_all_models()
        except Exception:
            pass
    if settings.PROBE_ALIASES_ON_STARTUP:
        try:
            await probe_aliases()
        except Exception:
            pass


@app.on_event("shutdown")
async def shutdown():
    from app.proxy import client as _http_client

    await _http_client.aclose()


def require_admin(
    x_admin_key: Optional[str] = Header(None, alias="X-Admin-Key"),
):
    """ADMIN_KEY 未配置时管理端点整体隐藏（404）。"""
    if not settings.ADMIN_KEY:
        raise HTTPException(status_code=404, detail="Not Found")
    if not x_admin_key or x_admin_key != settings.ADMIN_KEY:
        raise HTTPException(status_code=403, detail="Forbidden")


def _extract_key(authorization: Optional[str], x_api_key: Optional[str]) -> str:
    api_key = authorization or x_api_key
    if not api_key:
        raise HTTPException(status_code=401, detail="Missing API key")
    if api_key.startswith("Bearer "):
        api_key = api_key[7:]
    return api_key


def get_current_key(
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
) -> int:
    """返回当前用户 id：支持登录会话令牌（xkb_sess_*）与 API Key。

    账户接口（/auth/*）两种凭证都接受；/v1/* 推理接口同样接受会话令牌，
    方便登录后的在线对话直接调用，无需把 API Key 明文暴露给浏览器。
    """
    api_key = _extract_key(authorization, x_api_key)
    db = SessionLocal()
    try:
        if api_key.startswith("xkb_sess_"):
            payload = verify_session_token(api_key)
            if not payload:
                raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
            user = db.query(User).filter(User.id == int(payload.get("uid") or 0)).first()
            if not user or not user.is_active:
                raise HTTPException(status_code=403, detail="账号已被停用")
            if payload.get("pw") != password_fingerprint(user.password_hash):
                raise HTTPException(status_code=401, detail="登录已失效，请重新登录")
            return user.id
        key = verify_api_key(db, api_key)
        if not key:
            raise HTTPException(status_code=401, detail="Invalid API key")
        if key.expires_at is not None and key.expires_at < datetime.utcnow():
            raise HTTPException(status_code=401, detail="API key 已过期")
        user = db.query(User).filter(User.id == key.user_id).first()
        if not user or not user.is_active:
            raise HTTPException(status_code=403, detail="账号已被停用")
        return key.user_id
    finally:
        db.close()


# ---------------- auth ----------------


@router.post("/auth/register")
def register(data: UserRegister, db: Session = Depends(get_db)):
    rt = get_runtime()
    if not rt.get("registration_enabled", True):
        raise HTTPException(status_code=403, detail="站点暂未开放新用户注册，请稍后再试")
    if not data.accept_terms:
        raise HTTPException(
            status_code=400,
            detail="需接受服务条款：仅供学习参考与个人测试，禁止盈利性使用",
        )
    if get_user_by_username(db, data.username):
        raise HTTPException(status_code=400, detail="用户名已存在")
    if get_user_by_email(db, data.email):
        raise HTTPException(status_code=400, detail="邮箱已被注册")
    referrer = None
    if (data.ref or "").strip():
        ref_uid = parse_referral_code(data.ref)
        if ref_uid:
            referrer = db.query(User).filter(User.id == ref_uid, User.is_active == True).first()  # noqa: E712
    user, plain, prefix = create_user(db, data.username, data.email, data.password)
    bonus = Decimal(str(rt.get("new_user_bonus", 0)))
    if bonus > 0:
        add_balance(db, user.id, bonus, kind="bonus", note="新用户注册赠送")
    invite_bonus = Decimal(str(rt.get("invite_bonus", 0)))
    if referrer and referrer.id != user.id:
        db.add(Referral(inviter_id=referrer.id, invitee_id=user.id, bonus=invite_bonus))
        db.commit()
        if invite_bonus > 0:
            add_balance(db, referrer.id, invite_bonus, kind="invite", note=f"邀请好友 {user.username} 奖励")
            add_balance(db, user.id, invite_bonus, kind="invite", note="使用邀请码注册奖励")
    db.refresh(user)
    key = db.query(ApiKey).filter(ApiKey.user_id == user.id).order_by(ApiKey.id.asc()).first()
    access = issue_session_token(user.id, user.username, user.password_hash)
    return {
        "msg": "registered",
        "api_key": plain,
        "prefix": prefix,
        "key_id": key.id if key else None,
        "user_id": user.id,
        "username": user.username,
        "balance": float(user.balance),
        "terms": rt.get("terms", settings.TERMS_TEXT),
        "access_token": access,
        "token_type": "bearer",
        "expires_in": DEFAULT_TTL_SECONDS,
        "key_created": True,
    }


@router.post("/auth/login", response_model=TokenOut)
def login(data: UserLogin, db: Session = Depends(get_db)):
    user = authenticate_user(db, data.username, data.password)
    if not user:
        raise HTTPException(status_code=400, detail="用户名或密码错误")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="账号已被停用")
    now = datetime.utcnow()
    key = (
        db.query(ApiKey)
        .filter(
            ApiKey.user_id == user.id,
            ApiKey.is_active == True,  # noqa: E712
            or_(ApiKey.expires_at.is_(None), ApiKey.expires_at > now),
        )
        .order_by(ApiKey.id.asc())
        .first()
    )
    created = False
    plain: Optional[str] = None
    if not key:
        plain, key_hash, prefix = generate_api_key()
        key = ApiKey(user_id=user.id, key_hash=key_hash, prefix=prefix, name="default")
        db.add(key)
        db.commit()
        db.refresh(key)
        created = True
    # 关键修复：登录只签发会话令牌，不再轮换/失效任何 API Key。
    access = issue_session_token(user.id, user.username, user.password_hash)
    return TokenOut(
        api_key=plain,
        prefix=key.prefix,
        user_id=user.id,
        username=user.username,
        terms=get_runtime().get("terms", settings.TERMS_TEXT),
        key_id=key.id,
        balance=float(user.balance),
        access_token=access,
        token_type="bearer",
        expires_in=DEFAULT_TTL_SECONDS,
        key_created=created,
    )


@router.post("/auth/logout")
def logout():
    """会话令牌为无状态签名令牌，退出由客户端丢弃令牌即可。"""
    return {"ok": True, "message": "已退出登录，请同时清理本地保存的会话令牌"}


@router.get("/auth/me", response_model=UserOut)
def me(user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.patch("/auth/profile")
def update_profile(data: ProfileUpdate, user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    email = data.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="邮箱格式不正确")
    exists = db.query(User).filter(User.email == email, User.id != user_id).first()
    if exists:
        raise HTTPException(status_code=400, detail="邮箱已被其他账号使用")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.email = email
    db.commit()
    return {"ok": True, "email": user.email}


@router.post("/auth/change-password")
def change_password(data: PasswordChange, user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if not verify_password(data.old_password, user.password_hash):
        raise HTTPException(status_code=400, detail="当前密码不正确")
    if verify_password(data.new_password, user.password_hash):
        raise HTTPException(status_code=400, detail="新密码不能与当前密码相同")
    user.password_hash = hash_password(data.new_password)
    db.commit()
    # 密码变更后旧会话令牌自动失效；返回新令牌让当前设备保持登录。
    token = issue_session_token(user.id, user.username, user.password_hash)
    return {"ok": True, "access_token": token, "token_type": "bearer", "expires_in": DEFAULT_TTL_SECONDS}


@router.get("/auth/referral")
def my_referral(user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    rows = db.query(Referral).filter(Referral.inviter_id == user_id).order_by(Referral.id.desc()).all()
    invitee_ids = [r.invitee_id for r in rows]
    users = {u.id: u for u in db.query(User).filter(User.id.in_(invitee_ids)).all()} if invitee_ids else {}
    recent = []
    for r in rows[:10]:
        u = users.get(r.invitee_id)
        recent.append({
            "username": u.username if u else f"user#{r.invitee_id}",
            "bonus": float(r.bonus or 0),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        })
    return {
        "code": make_referral_code(user_id),
        "bonus_each": float(get_runtime().get("invite_bonus", 0)),
        "invited_count": len(rows),
        "total_bonus": round(sum(float(r.bonus or 0) for r in rows), 6),
        "recent": recent,
    }


@router.get("/auth/balance", response_model=BalanceOut)
def balance(user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    bal = get_user_balance(db, user_id)
    rt = get_runtime()
    stats = signin_stats(db, user_id)
    return BalanceOut(
        balance=float(bal),
        daily_checkin_amount=float(rt.get("daily_checkin_amount", 0)),
        price_in=float(rt.get("price_in", 0.002)),
        price_out=float(rt.get("price_out", 0.008)),
        signed_in_today=bool(stats["signed_in_today"]),
        checkin_streak=stats["checkin_streak"],
        checkin_month_count=stats["checkin_month_count"],
        checkin_dates=stats["checkin_dates"],
        invite_bonus=float(rt.get("invite_bonus", 0)),
    )


@router.post("/auth/signin", response_model=SignInOut)
def do_signin(user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    return signin(db, user_id)


@router.post("/auth/redeem")
def redeem(data: RedeemRequest, user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    code = data.code.strip()
    row = db.query(RedeemCode).filter(RedeemCode.code == code).first()
    if not row or not row.enabled:
        raise HTTPException(status_code=404, detail="兑换码不存在或已停用")
    if row.expires_at is not None and row.expires_at < datetime.utcnow():
        raise HTTPException(status_code=400, detail="兑换码已过期")
    if row.used_count >= row.max_uses:
        raise HTTPException(status_code=400, detail="兑换码已被使用完")
    res = db.execute(
        update(RedeemCode)
        .where(RedeemCode.id == row.id, RedeemCode.used_count < RedeemCode.max_uses, RedeemCode.enabled == True)  # noqa: E712
        .values(used_count=RedeemCode.used_count + 1)
    )
    if res.rowcount == 0:
        raise HTTPException(status_code=400, detail="兑换码已被领取完")
    amount = float(row.amount)
    bal = add_balance(db, user_id, row.amount, kind="redeem", note=f"兑换码 {code[:4]}***")
    return {"success": True, "amount": amount, "balance": float(bal), "message": f"兑换成功，到账 {amount:g} 元"}


@router.get("/auth/transactions", response_model=List[TransactionOut])
def transactions(
    user_id: int = Depends(get_current_key),
    db: Session = Depends(get_db),
    limit: int = 50,
):
    return (
        db.query(Transaction)
        .filter(Transaction.user_id == user_id)
        .order_by(Transaction.id.desc())
        .limit(min(max(limit, 1), 200))
        .all()
    )


# ---------------- keys ----------------


def _key_out(k: ApiKey) -> ApiKeyOut:
    return ApiKeyOut(
        id=k.id, prefix=k.prefix, name=k.name, is_active=k.is_active,
        created_at=k.created_at, last_used=k.last_used, expires_at=k.expires_at,
        quota=float(k.quota) if k.quota is not None else None,
        used=float(k.used or 0), allowed_models=k.allowed_models or "",
    )


@router.get("/auth/keys", response_model=List[ApiKeyOut])
def list_keys(user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    rows = (
        db.query(ApiKey)
        .filter(ApiKey.user_id == user_id)
        .order_by(ApiKey.id.asc())
        .all()
    )
    return [_key_out(k) for k in rows]


@router.post("/auth/keys", response_model=TokenOut)
def create_key(
    data: Optional[KeyCreate] = None,
    user_id: int = Depends(get_current_key),
    db: Session = Depends(get_db),
):
    """新建一把 Key：支持名称、过期天数、额度上限与允许模型（逗号分隔，可用 * 通配）。"""
    data = data or KeyCreate()
    name = str(data.name or "additional")[:64]
    expires_at = datetime.utcnow() + timedelta(days=data.expires_in_days) if data.expires_in_days else None
    plain, key_hash, prefix = generate_api_key()
    new_key = ApiKey(
        user_id=user_id,
        key_hash=key_hash,
        prefix=prefix,
        name=name,
        expires_at=expires_at,
        quota=data.quota,
        allowed_models=(data.allowed_models or "").strip()[:1000],
    )
    db.add(new_key)
    db.commit()
    db.refresh(new_key)
    user = db.query(User).filter(User.id == user_id).first()
    return TokenOut(
        api_key=plain, prefix=prefix, user_id=user.id, username=user.username,
        key_id=new_key.id, balance=float(user.balance), expires_at=expires_at,
        quota=data.quota, allowed_models=new_key.allowed_models or "",
    )


@router.patch("/auth/keys/{key_id}", response_model=ApiKeyOut)
def patch_key(
    key_id: int, data: KeyPatch,
    user_id: int = Depends(get_current_key), db: Session = Depends(get_db),
):
    target = db.query(ApiKey).filter(ApiKey.id == key_id, ApiKey.user_id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Key not found")
    fields = data.model_fields_set
    if data.name is not None:
        target.name = data.name[:64]
    if data.is_active is not None:
        target.is_active = data.is_active
    if "quota" in fields:
        target.quota = data.quota
    if data.allowed_models is not None:
        target.allowed_models = data.allowed_models.strip()[:1000]
    if data.expires_in_days is not None:
        target.expires_at = datetime.utcnow() + timedelta(days=data.expires_in_days)
    db.commit()
    db.refresh(target)
    return _key_out(target)


@router.delete("/auth/keys/{key_id}")
def delete_key(
    key_id: int, user_id: int = Depends(get_current_key), db: Session = Depends(get_db)
):
    target = (
        db.query(ApiKey)
        .filter(ApiKey.id == key_id, ApiKey.user_id == user_id)
        .first()
    )
    if not target:
        raise HTTPException(status_code=404, detail="Key not found")
    db.delete(target)
    db.commit()
    return {"msg": "deleted"}


@router.post("/auth/keys/{key_id}/rotate")
def rotate_key(
    key_id: int, user_id: int = Depends(get_current_key), db: Session = Depends(get_db)
):
    """轮换 Key 明文：旧 Key 立即失效，名称 / 额度 / 模型白名单 / 过期时间保持不变。"""
    target = db.query(ApiKey).filter(ApiKey.id == key_id, ApiKey.user_id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Key not found")
    plain, key_hash, prefix = generate_api_key()
    target.key_hash = key_hash
    target.prefix = prefix
    db.commit()
    db.refresh(target)
    return {
        "id": target.id,
        "name": target.name,
        "api_key": plain,
        "prefix": prefix,
        "message": "已轮换，旧 Key 立即失效；请保存新的明文",
    }


@router.get("/auth/usage", response_model=List[UsageOut])
def usage(
    user_id: int = Depends(get_current_key),
    db: Session = Depends(get_db),
    limit: int = 50,
    offset: int = 0,
    model: Optional[str] = None,
    days: Optional[int] = None,
    key_id: Optional[int] = None,
):
    q = db.query(UsageLog).filter(UsageLog.user_id == user_id)
    if model:
        q = q.filter(or_(UsageLog.model == model, UsageLog.alias == model))
    if key_id:
        q = q.filter(UsageLog.api_key_id == key_id)
    if days and days > 0:
        q = q.filter(UsageLog.created_at >= datetime.utcnow() - timedelta(days=min(days, 365)))
    return q.order_by(UsageLog.created_at.desc()).offset(max(offset, 0)).limit(min(limit, 200)).all()


@router.get("/auth/usage/summary")
def usage_summary(
    user_id: int = Depends(get_current_key),
    db: Session = Depends(get_db),
    days: int = 30,
):
    days = min(max(days, 1), 365)
    since = (datetime.utcnow() - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    rows = db.query(UsageLog).filter(UsageLog.user_id == user_id, UsageLog.created_at >= since).all()
    keys = {k.id: k for k in db.query(ApiKey).filter(ApiKey.user_id == user_id).all()}
    daily = {}
    for i in range(days):
        d = (since + timedelta(days=i)).strftime("%Y-%m-%d")
        daily[d] = {"date": d, "requests": 0, "tokens": 0, "prompt_tokens": 0, "completion_tokens": 0, "cost": 0.0, "errors": 0}
    by_model: Dict[str, dict] = {}
    by_upstream: Dict[str, dict] = {}
    by_key: Dict[int, dict] = {}
    by_endpoint: Dict[str, dict] = {}
    total_req = total_tokens = total_prompt = total_completion = total_errors = 0
    total_cost = 0.0
    total_latency = 0

    def _is_error(r):
        return str(r.status or "ok").lower() not in ("ok", "success", "completed")

    for r in rows:
        day = r.created_at.strftime("%Y-%m-%d")
        if day not in daily:
            daily[day] = {"date": day, "requests": 0, "tokens": 0, "prompt_tokens": 0, "completion_tokens": 0, "cost": 0.0, "errors": 0}
        p_tok, c_tok, t_tok = int(r.prompt_tokens or 0), int(r.completion_tokens or 0), int(r.total_tokens or 0)
        cost = float(r.cost or 0)
        err = 1 if _is_error(r) else 0
        entry = daily[day]
        entry["requests"] += 1; entry["tokens"] += t_tok; entry["prompt_tokens"] += p_tok
        entry["completion_tokens"] += c_tok; entry["cost"] += cost; entry["errors"] += err
        total_req += 1; total_tokens += t_tok; total_prompt += p_tok; total_completion += c_tok
        total_cost += cost; total_errors += err; total_latency += int(r.latency_ms or 0)

        m = by_model.setdefault(r.model, {"model": r.model, "requests": 0, "tokens": 0, "prompt_tokens": 0, "completion_tokens": 0, "cost": 0.0, "errors": 0, "latency_total": 0})
        m["requests"] += 1; m["tokens"] += t_tok; m["prompt_tokens"] += p_tok; m["completion_tokens"] += c_tok
        m["cost"] += cost; m["errors"] += err; m["latency_total"] += int(r.latency_ms or 0)

        up_name = r.upstream or "unknown"
        u = by_upstream.setdefault(up_name, {"upstream": up_name, "requests": 0, "tokens": 0, "cost": 0.0, "errors": 0})
        u["requests"] += 1; u["tokens"] += t_tok; u["cost"] += cost; u["errors"] += err

        krow = keys.get(r.api_key_id)
        k = by_key.setdefault(int(r.api_key_id), {
            "key_id": int(r.api_key_id), "name": (krow.name if krow else "已删除 Key"),
            "prefix": (krow.prefix if krow else "—"), "requests": 0, "tokens": 0, "cost": 0.0,
        })
        k["requests"] += 1; k["tokens"] += t_tok; k["cost"] += cost

        ep = r.endpoint or "unknown"
        e = by_endpoint.setdefault(ep, {"endpoint": ep, "requests": 0, "tokens": 0, "cost": 0.0})
        e["requests"] += 1; e["tokens"] += t_tok; e["cost"] += cost

    models_out = []
    for m in by_model.values():
        req = max(m["requests"], 1)
        m["avg_latency_ms"] = round(m.pop("latency_total") / req)
        m["cost"] = round(m["cost"], 6)
        models_out.append(m)
    models_out.sort(key=lambda x: x["tokens"], reverse=True)
    for e in by_endpoint.values():
        e["cost"] = round(e["cost"], 6)
    for k in by_key.values():
        k["cost"] = round(k["cost"], 6)
    for u in by_upstream.values():
        u["cost"] = round(u["cost"], 6)
    daily_list = [daily[d] for d in sorted(daily)]
    for d in daily_list:
        d["cost"] = round(d["cost"], 6)
    peak = max(daily_list, key=lambda d: (d["tokens"], d["requests"]), default=None)
    active_days = sum(1 for d in daily_list if d["requests"] > 0)
    return {
        "days": days,
        "total_requests": total_req,
        "total_tokens": total_tokens,
        "prompt_tokens": total_prompt,
        "completion_tokens": total_completion,
        "total_cost": round(total_cost, 6),
        "avg_latency_ms": round(total_latency / max(total_req, 1)),
        "success_requests": total_req - total_errors,
        "error_requests": total_errors,
        "success_rate": round((total_req - total_errors) / total_req, 4) if total_req else 1.0,
        "active_days": active_days,
        "peak_day": ({"date": peak["date"], "tokens": peak["tokens"], "requests": peak["requests"]} if peak and peak["requests"] else None),
        "daily": daily_list,
        "by_model": models_out[:30],
        "by_upstream": sorted(by_upstream.values(), key=lambda x: x["tokens"], reverse=True),
        "by_key": sorted(by_key.values(), key=lambda x: x["tokens"], reverse=True),
        "by_endpoint": sorted(by_endpoint.values(), key=lambda x: x["requests"], reverse=True),
    }


@router.get("/auth/usage/export")
def usage_export(
    user_id: int = Depends(get_current_key),
    db: Session = Depends(get_db),
    days: int = 30,
    model: Optional[str] = None,
    key_id: Optional[int] = None,
):
    """导出用量明细 CSV（带 BOM，Excel 可直接打开）。"""
    q = db.query(UsageLog).filter(UsageLog.user_id == user_id)
    if days and days > 0:
        q = q.filter(UsageLog.created_at >= datetime.utcnow() - timedelta(days=min(days, 365)))
    if model:
        q = q.filter(or_(UsageLog.model == model, UsageLog.alias == model))
    if key_id:
        q = q.filter(UsageLog.api_key_id == key_id)
    rows = q.order_by(UsageLog.created_at.desc()).limit(5000).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["时间(UTC)", "请求ID", "模型", "别名", "上游", "上游模型", "接口", "输入Token", "输出Token", "总Token", "费用(元)", "耗时(ms)", "状态"])
    for r in rows:
        writer.writerow([
            r.created_at.strftime("%Y-%m-%d %H:%M:%S") if r.created_at else "",
            r.request_id or "", r.model or "", r.alias or "", r.upstream or "", r.upstream_model or "",
            r.endpoint or "", r.prompt_tokens or 0, r.completion_tokens or 0, r.total_tokens or 0,
            f"{float(r.cost or 0):.6f}", r.latency_ms or 0, r.status or "ok",
        ])
    content = "\ufeff" + buf.getvalue()
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="xkb-usage.csv"'},
    )


# ---------------- proxy ----------------


@router.post("/v1/chat/completions")
async def chat_completions(
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
):
    raw = _extract_bearer(authorization, x_api_key)
    scope = raw[:24] if raw else "anonymous"
    await limiter.check(0, scope)
    return await proxy_chat_completions(request, authorization, x_api_key)


@router.post("/v1/messages")
async def anthropic_messages(
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
):
    """Anthropic Messages API 兼容入口（Claude Code / Anthropic SDK 可直接接入）。"""
    raw = _extract_bearer(authorization, x_api_key)
    scope = raw[:24] if raw else "anonymous"
    await limiter.check(0, scope)
    return await proxy_anthropic_messages(request, authorization, x_api_key)


@router.post("/v1/messages/count_tokens")
async def anthropic_count_tokens(request: Request):
    """Anthropic count_tokens 兼容：粗略估算，仅用于客户端上下文提示。"""
    try:
        body = await request.json()
    except Exception:
        body = {}
    text = json.dumps(body.get("messages") or [], ensure_ascii=False) + json.dumps(body.get("system") or "", ensure_ascii=False)
    return {"input_tokens": max(1, len(text) // 3)}


@router.get("/v1/catalog")
async def model_market():
    """模型广场：别名目录 + 能力标签 + 线路 + 价格 + 可用状态。"""
    catalog = model_catalog()
    raw_models: List[dict] = []
    for up in enabled_upstreams():
        if not (up.api_key or up.name == "dsh"):
            continue
        for mid in up.models:
            if settings.FILTER_SYNCED_TO_ALIASES and up.name not in ("dsh",) and not up.models_static:
                # 非白名单上游只展示被别名引用的模型，避免列表过长且不可用
                if mid not in {m["upstream_model"] for m in catalog}:
                    continue
            raw_models.append({
                "id": mid, "object": "model", "owned_by": up.name, "provider": up.name,
                "provider_label": {"nvidia": "NVIDIA", "amd": "AMD Radeon", "dsh": "DSH 本机"}.get(up.name, up.name),
                "is_alias": False, "status": "available",
                "tags": ["general"], "price_in": float(get_runtime()["price_in"]),
                "price_out": float(get_runtime()["price_out"]),
                "capabilities": {"chat": True, "stream": bool(up.api_key or up.name == "dsh")},
            })
    existing = {m["id"] for m in catalog}
    for m in raw_models:
        if m["id"] not in existing:
            catalog.append(m)
            existing.add(m["id"])
    return {"object": "list", "data": catalog, "total": len(catalog)}


@router.get("/v1/aliases/health")
async def aliases_health():
    if settings.AUTO_SYNC_MODELS:
        try:
            await sync_all_models()
        except Exception:
            pass
    health_map = alias_health()
    probes = probe_results()
    counts: Dict[str, int] = {}
    for alias, info in health_map.items():
        p = probes.get(alias)
        if p is not None and p.get("ok") == "false":
            info = dict(info)
            info["status"] = "unreachable"
            info["probe_reason"] = p.get("reason", "")
        health_map[alias] = info
        counts[info["status"]] = counts.get(info["status"], 0) + 1
    return {"object": "alias.health", "summary": counts, "aliases": health_map}


@router.post("/v1/aliases/probe")
async def aliases_probe():
    results = await probe_aliases()
    ok = sum(1 for r in results.values() if r.get("ok") == "true")
    return {"object": "alias.probe", "total": len(results), "usable": ok, "unusable": len(results) - ok, "results": results}


@router.get("/v1/models")
async def list_models():
    """OpenAI 兼容模型列表：品牌别名 + 白名单/已引用上游模型（含能力元数据）。"""
    models: List[dict] = []
    seen = set()
    catalog = model_catalog()
    catalog_by_id = {m["id"]: m for m in catalog}
    for alias, info in alias_table().items():
        _, actual_model = effective_target(alias)
        meta = catalog_by_id.get(alias, {})
        models.append(
            {
                "id": alias,
                "object": "model",
                "owned_by": meta.get("provider") or info["upstream"],
                "provider": info["upstream"],
                "upstream_model": actual_model,
                "name": meta.get("name", alias),
                "tags": meta.get("tags", ["general"]),
                "status": meta.get("status", "available"),
                "price_in": meta.get("price_in"),
                "price_out": meta.get("price_out"),
                "capabilities": meta.get("capabilities", {"chat": True}),
            }
        )
        seen.add(alias)
    referenced = {m["upstream_model"] for m in catalog if m.get("upstream_model")}
    for up in enabled_upstreams():
        if not (up.api_key or up.name == "dsh"):
            continue
        for mid in up.models:
            if mid in seen:
                continue
            if settings.FILTER_SYNCED_TO_ALIASES and up.name != "dsh" and not up.models_static and mid not in referenced:
                continue
            seen.add(mid)
            models.append({
                "id": mid, "object": "model", "owned_by": up.name, "provider": up.name,
                "upstream_model": mid, "name": mid, "tags": ["general"], "status": "available",
                "price_in": float(get_runtime()["price_in"]), "price_out": float(get_runtime()["price_out"]),
                "capabilities": {"chat": True, "stream": bool(up.api_key or up.name == "dsh")},
            })
    return {"object": "list", "data": models}


@router.get("/pricing")
def pricing():
    meta = public_meta()
    return {
        **meta,
        "currency": "CNY",
        "unit": "per_1k_tokens",
        "checkin_enabled": float(meta["daily_checkin_amount"]) > 0,
        "upstreams": [
            {"name": u.name, "enabled": u.enabled, "configured": bool(u.api_key or u.name == "dsh")}
            for u in enabled_upstreams()
        ],
    }


@router.get("/upstreams", response_model=List[UpstreamOut])
async def list_upstreams():
    out = []

    async def probe(up):
        configured = bool(up.api_key or up.name == "dsh")
        reachable = None
        latency = None
        err = up.last_error
        if configured and (up.api_key or up.name == "dsh"):
            t0 = time.monotonic()
            try:
                async with httpx.AsyncClient(timeout=4.0) as hc:
                    r = await hc.get(up.endpoint("/models"), headers=up.headers())
                latency = int((time.monotonic() - t0) * 1000)
                reachable = r.status_code < 400
                if not reachable:
                    err = f"HTTP {r.status_code}"
            except Exception as exc:
                reachable = False
                err = str(exc)[:160]
        return UpstreamOut(
            name=up.name, base_url=up.base_url, enabled=up.enabled,
            model_count=len(up.models), last_error=err,
            configured=configured, reachable=reachable, latency_ms=latency,
        )

    results = await asyncio.gather(*[probe(u) for u in enabled_upstreams()], return_exceptions=True)
    for r in results:
        if isinstance(r, UpstreamOut):
            out.append(r)
    return out


@router.get("/health")
def health():
    meta = public_meta()
    ups = []
    for up in enabled_upstreams():
        has_key = bool(up.api_key or up.name == "dsh")
        ups.append({
            "name": up.name,
            "enabled": bool(up.enabled and has_key),
            "has_key": has_key,
            "configured": has_key,
            "model_count": len(up.models),
            "last_error": up.last_error,
            "base_url": up.base_url,
        })
    ok = any(u["enabled"] for u in ups)
    return {
        "ok": ok,
        "status": "ok" if ok else "degraded",
        "version": APP_VERSION,
        "brand": BRAND,
        "meta": meta,
        "upstreams": ups,
        "daily_checkin_amount": meta["daily_checkin_amount"],
        "terms": meta["terms"],
        "terms_accepted_required": True,
        "features": ["openai-chat", "anthropic-messages", "streaming", "multi-upstream", "daily-checkin", "redeem-codes", "key-quotas", "session-tokens", "account-settings", "referrals", "usage-export", "key-rotate", "playground-session-auth"],
    }


app.include_router(router)


# ---------------- admin ----------------


admin_router = APIRouter(prefix=f"{settings.API_PREFIX}/admin", dependencies=[Depends(require_admin)])


@admin_router.get("/stats")
def admin_stats(db: Session = Depends(get_db)):
    today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    users = db.query(func.count(User.id)).scalar() or 0
    active_keys = (
        db.query(func.count(ApiKey.id)).filter(ApiKey.is_active == True).scalar()  # noqa: E712
        or 0
    )
    today_calls, today_cost, today_tokens = (
        db.query(func.count(UsageLog.id), func.coalesce(func.sum(UsageLog.cost), 0), func.coalesce(func.sum(UsageLog.total_tokens), 0))
        .filter(UsageLog.created_at >= today)
        .first()
    )
    signin_today = (
        db.query(func.count(SignInLog.id)).filter(SignInLog.created_at >= today).scalar()
        or 0
    )
    top_models = (
        db.query(UsageLog.alias, func.count(UsageLog.id).label("calls"))
        .filter(UsageLog.created_at >= today)
        .group_by(UsageLog.alias)
        .order_by(func.count(UsageLog.id).desc())
        .limit(10)
        .all()
    )
    total_calls, total_cost, total_tokens = (
        db.query(func.count(UsageLog.id), func.coalesce(func.sum(UsageLog.cost), 0), func.coalesce(func.sum(UsageLog.total_tokens), 0)).first()
    )
    new_users_7d = db.query(func.count(User.id)).filter(User.created_at >= today - timedelta(days=6)).scalar() or 0
    since = today - timedelta(days=13)
    daily = {}
    for i in range(14):
        d = (since + timedelta(days=i)).strftime("%Y-%m-%d")
        daily[d] = {"date": d, "calls": 0, "cost": 0.0, "tokens": 0}
    rows14 = db.query(UsageLog.created_at, UsageLog.cost, UsageLog.total_tokens).filter(UsageLog.created_at >= since).all()
    for created_at, cost, tokens in rows14:
        day = created_at.strftime("%Y-%m-%d")
        if day in daily:
            daily[day]["calls"] += 1
            daily[day]["cost"] += float(cost or 0)
            daily[day]["tokens"] += int(tokens or 0)
    daily_list = [daily[d] for d in sorted(daily)]
    for d in daily_list:
        d["cost"] = round(d["cost"], 6)
    return {
        "users": users,
        "active_keys": active_keys,
        "new_users_7d": new_users_7d,
        "totals": {"calls": total_calls or 0, "cost": round(float(total_cost or 0), 6), "tokens": int(total_tokens or 0)},
        "today": {
            "calls": today_calls or 0,
            "cost": float(today_cost or 0),
            "tokens": int(today_tokens or 0),
            "signins": signin_today,
        },
        "daily": daily_list,
        "top_models_today": [{"alias": a or "(raw)", "calls": c} for a, c in top_models],
    }


@admin_router.get("/users")
def admin_users(
    db: Session = Depends(get_db), limit: int = 50, offset: int = 0, q: Optional[str] = None
):
    query = db.query(User)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(or_(User.username.ilike(like), User.email.ilike(like)))
    rows = query.order_by(User.id.desc()).offset(max(offset, 0)).limit(min(limit, 200)).all()
    total = query.count()
    return {
        "total": total,
        "items": [
            {
                "id": u.id,
                "username": u.username,
                "email": u.email,
                "balance": float(u.balance),
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
            for u in rows
        ],
    }


@admin_router.post("/users/{user_id}/balance")
def admin_adjust_balance(
    user_id: int, data: dict, db: Session = Depends(get_db)
):
    """调整余额：body {"delta": 5, "note": "..."} 加 5 元，负数扣减。"""
    try:
        delta = Decimal(str(data.get("delta")))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="delta 必须是数字")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if float(user.balance) + float(delta) < 0:
        raise HTTPException(status_code=400, detail="扣减后余额不能为负")
    bal = add_balance(db, user_id, delta, kind="admin", note=str(data.get("note") or "管理员调账")[:255])
    return {"id": user.id, "balance": float(bal)}


@admin_router.post("/users/{user_id}/status")
def admin_set_status(user_id: int, data: dict, db: Session = Depends(get_db)):
    is_active = bool(data.get("is_active", True))
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.is_active = is_active
    db.commit()
    return {"id": user.id, "is_active": user.is_active}


@admin_router.get("/usage")
def admin_usage(db: Session = Depends(get_db), limit: int = 100, user_id: Optional[int] = None, model: Optional[str] = None):
    q = db.query(UsageLog)
    if user_id:
        q = q.filter(UsageLog.user_id == user_id)
    if model:
        q = q.filter(UsageLog.model == model)
    rows = q.order_by(UsageLog.id.desc()).limit(min(limit, 500)).all()
    return [
        {
            "id": r.id, "user_id": r.user_id, "alias": r.alias, "model": r.model,
            "upstream": r.upstream, "upstream_model": r.upstream_model,
            "prompt_tokens": r.prompt_tokens, "completion_tokens": r.completion_tokens,
            "total_tokens": r.total_tokens, "cost": float(r.cost), "latency_ms": r.latency_ms,
            "status": r.status, "request_id": r.request_id,
            "ip_address": r.ip_address,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@admin_router.get("/redeem-codes")
def admin_list_redeem_codes(db: Session = Depends(get_db)):
    rows = db.query(RedeemCode).order_by(RedeemCode.id.desc()).limit(200).all()
    return [
        {
            "id": r.id, "code": r.code, "amount": float(r.amount), "max_uses": r.max_uses,
            "used_count": r.used_count, "enabled": r.enabled, "note": r.note,
            "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@admin_router.post("/redeem-codes")
def admin_create_redeem_code(data: RedeemCodeCreate, db: Session = Depends(get_db)):
    code = (data.code or "").strip().upper() or ("XK-" + secrets.token_hex(4).upper())
    if db.query(RedeemCode).filter(RedeemCode.code == code).first():
        raise HTTPException(status_code=409, detail="兑换码已存在")
    expires_at = datetime.utcnow() + timedelta(days=data.expires_in_days) if data.expires_in_days else None
    row = RedeemCode(
        code=code, amount=Decimal(str(data.amount)), max_uses=data.max_uses,
        expires_at=expires_at, note=data.note,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "code": row.code, "amount": float(row.amount), "max_uses": row.max_uses, "used_count": row.used_count, "enabled": row.enabled, "expires_at": row.expires_at.isoformat() if row.expires_at else None}


@admin_router.post("/redeem-codes/batch")
def admin_create_redeem_codes_batch(data: RedeemCodeBatchCreate, db: Session = Depends(get_db)):
    """批量生成兑换码（默认 5 个，最多 100 个），用于活动发放或社区福利。"""
    prefix = (data.prefix or "XK").strip().upper()[:8] or "XK"
    expires_at = datetime.utcnow() + timedelta(days=data.expires_in_days) if data.expires_in_days else None
    created = []
    attempts = 0
    while len(created) < data.count and attempts < data.count * 5 + 10:
        attempts += 1
        code = f"{prefix}-" + secrets.token_hex(4).upper()
        if db.query(RedeemCode).filter(RedeemCode.code == code).first():
            continue
        row = RedeemCode(
            code=code, amount=Decimal(str(data.amount)), max_uses=data.max_uses,
            expires_at=expires_at, note=data.note,
        )
        db.add(row)
        db.flush()
        created.append({
            "id": row.id, "code": row.code, "amount": float(row.amount), "max_uses": row.max_uses,
            "used_count": 0, "enabled": True, "note": row.note,
            "expires_at": row.expires_at.isoformat() if row.expires_at else None,
        })
    db.commit()
    return {"count": len(created), "codes": created}


@admin_router.delete("/redeem-codes/{code_id}")
def admin_delete_redeem_code(code_id: int, db: Session = Depends(get_db)):
    row = db.query(RedeemCode).filter(RedeemCode.id == code_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="兑换码不存在")
    db.delete(row)
    db.commit()
    return {"ok": True}


@admin_router.get("/settings")
def admin_get_settings():
    return {"settings": get_runtime(), "spec": {k: {"default": v[0], "type": v[1], "description": v[2]} for k, v in __import__("app.runtime", fromlist=["SPEC"]).SPEC.items()}}


@admin_router.put("/settings")
def admin_put_settings(data: Dict[str, Any], db: Session = Depends(get_db)):
    updated = update_runtime(db, data)
    return {"settings": updated}


app.include_router(admin_router)

# 静态站点板块（基于 server/ 目录定位，不依赖启动时的工作目录）
BASE_DIR = Path(__file__).resolve().parent.parent
SITE_DIR = BASE_DIR / "site"
STATIC_DIR = BASE_DIR / "app" / "static"
app.mount("/site", StaticFiles(directory=str(SITE_DIR), html=True), name="site")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR), html=True), name="static")


@app.get("/", response_class=HTMLResponse)
def index():
    """默认工作台：优先新版门户（site/index.html），否则回退单文件面板。"""
    site_index = SITE_DIR / "index.html"
    if site_index.exists():
        return HTMLResponse(content=site_index.read_text(encoding="utf-8"))
    html = (STATIC_DIR / "panel.html").read_text(encoding="utf-8")
    html = html.replace("{{PREFIX}}", settings.API_PREFIX).replace("{{BRAND}}", BRAND)
    return HTMLResponse(content=html)


@app.get("/panel", response_class=HTMLResponse)
def legacy_panel():
    html = (STATIC_DIR / "panel.html").read_text(encoding="utf-8")
    html = html.replace("{{PREFIX}}", settings.API_PREFIX).replace("{{BRAND}}", BRAND)
    return HTMLResponse(content=html)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=settings.PROXY_PORT)
