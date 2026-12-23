from datetime import datetime, timedelta
from decimal import Decimal
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth import (
    authenticate_user,
    create_user,
    generate_api_key,
    get_user_by_email,
    get_user_by_username,
    verify_api_key,
)
from app.config import BRAND, settings
from app.credits import get_user_balance, signin
from app.database import SessionLocal, get_db, init_db
from app.models import ApiKey, SignInLog, UsageLog, User
from app.proxy import proxy_chat_completions
from app.probe import probe_aliases, probe_results, usable_aliases
from app.ratelimit import configure as configure_ratelimit
from app.ratelimit import limiter
from app.schemas import (
    ApiKeyOut,
    BalanceOut,
    SignInOut,
    TokenOut,
    UpstreamOut,
    UsageOut,
    UserLogin,
    UserOut,
    UserRegister,
)
from app.upstreams import (
    alias_health,
    alias_table,
    effective_target,
    enabled_upstreams,
    registry,
    resolve_alias,
    sync_all_models,
)

app = FastAPI(title="LLM Model Proxy", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

router = APIRouter(prefix=settings.API_PREFIX)


@app.on_event("startup")
async def startup():
    init_db()
    configure_ratelimit(settings.RATE_LIMIT_PER_MIN, settings.MAX_CONCURRENT_PER_USER)
    if settings.AUTO_SYNC_MODELS:
        await sync_all_models()
    if settings.PROBE_ALIASES_ON_STARTUP:
        await probe_aliases()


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
    """返回当前 API Key 的 user_id。session 关闭后不再触碰 ORM 属性，避免 DetachedInstanceError。"""
    api_key = _extract_key(authorization, x_api_key)
    db = SessionLocal()
    try:
        key = verify_api_key(db, api_key)
        if not key:
            raise HTTPException(status_code=401, detail="Invalid API key")
        return key.user_id
    finally:
        db.close()


# ---------------- auth ----------------


@router.post("/auth/register")
def register(data: UserRegister, db: Session = Depends(get_db)):
    if not data.accept_terms:
        raise HTTPException(
            status_code=400,
            detail="需接受服务条款：仅供学习参考与个人测试，禁止盈利性使用",
        )
    if get_user_by_username(db, data.username):
        raise HTTPException(status_code=400, detail="用户名已存在")
    if get_user_by_email(db, data.email):
        raise HTTPException(status_code=400, detail="邮箱已被注册")
    user, plain, prefix = create_user(db, data.username, data.email, data.password)
    if settings.NEW_USER_BONUS > 0:
        user.balance = settings.NEW_USER_BONUS
        db.commit()
        db.refresh(user)
    return {
        "msg": "registered",
        "api_key": plain,
        "prefix": prefix,
        "user_id": user.id,
        "username": user.username,
        "balance": float(user.balance),
        "terms": settings.TERMS_TEXT,
    }


@router.post("/auth/login", response_model=TokenOut)
def login(data: UserLogin, db: Session = Depends(get_db)):
    user = authenticate_user(db, data.username, data.password)
    if not user:
        raise HTTPException(status_code=400, detail="用户名或密码错误")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="账号已被停用")
    key = (
        db.query(ApiKey)
        .filter(ApiKey.user_id == user.id, ApiKey.is_active == True)  # noqa: E712
        .order_by(ApiKey.id.asc())
        .first()
    )
    if not key:
        plain, key_hash, prefix = generate_api_key()
        key = ApiKey(user_id=user.id, key_hash=key_hash, prefix=prefix, name="default")
        db.add(key)
        db.commit()
        db.refresh(key)
        return TokenOut(
            api_key=plain, prefix=prefix, user_id=user.id, username=user.username,
            terms=settings.TERMS_TEXT,
        )
    # 明文只存哈希，登录时轮换出一把新 key 返回给用户
    plain, key_hash, prefix = generate_api_key()
    key.key_hash = key_hash
    key.prefix = prefix
    db.commit()
    return TokenOut(
        api_key=plain, prefix=prefix, user_id=user.id, username=user.username,
        terms=settings.TERMS_TEXT,
    )


@router.get("/auth/me", response_model=UserOut)
def me(user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.get("/auth/balance", response_model=BalanceOut)
def balance(user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    bal = get_user_balance(db, user_id)
    return BalanceOut(
        balance=float(bal),
        daily_checkin_amount=settings.DAILY_CHECKIN_AMOUNT,
        price_in=settings.DEFAULT_PRICE_IN,
        price_out=settings.DEFAULT_PRICE_OUT,
    )


@router.post("/auth/signin", response_model=SignInOut)
def do_signin(user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    return signin(db, user_id)


# ---------------- keys ----------------


@router.get("/auth/keys", response_model=List[ApiKeyOut])
def list_keys(user_id: int = Depends(get_current_key), db: Session = Depends(get_db)):
    return (
        db.query(ApiKey)
        .filter(ApiKey.user_id == user_id)
        .order_by(ApiKey.id.asc())
        .all()
    )


@router.post("/auth/keys", response_model=TokenOut)
def create_key(
    user_id: int = Depends(get_current_key),
    db: Session = Depends(get_db),
    data: Optional[dict] = None,
):
    """新建一把 Key。body 可传 {"name": "...", "expires_in_days": 30}。"""
    data = data or {}
    name = str(data.get("name") or "additional")[:64]
    expires_at = None
    days = data.get("expires_in_days")
    if days:
        try:
            expires_at = datetime.utcnow() + timedelta(days=int(days))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="expires_in_days 必须是整数")
    plain, key_hash, prefix = generate_api_key()
    new_key = ApiKey(
        user_id=user_id,
        key_hash=key_hash,
        prefix=prefix,
        name=name,
        expires_at=expires_at,
    )
    db.add(new_key)
    db.commit()
    user = db.query(User).filter(User.id == user_id).first()
    return TokenOut(
        api_key=plain, prefix=prefix, user_id=user.id, username=user.username
    )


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


@router.get("/auth/usage", response_model=List[UsageOut])
def usage(
    user_id: int = Depends(get_current_key),
    db: Session = Depends(get_db),
    limit: int = 50,
):
    return (
        db.query(UsageLog)
        .filter(UsageLog.user_id == user_id)
        .order_by(UsageLog.created_at.desc())
        .limit(min(limit, 200))
        .all()
    )


# ---------------- proxy ----------------


@router.post("/v1/chat/completions")
async def chat_completions(
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
):
    raw = authorization or x_api_key or ""
    if raw.startswith("Bearer "):
        raw = raw[7:]
    scope = raw[:24] if raw else "anonymous"
    await limiter.check(0, scope)
    return await proxy_chat_completions(request, authorization, x_api_key)


@router.get("/v1/aliases/health")
async def aliases_health():
    """品牌别名到上游模型的实际映射与健康状态。

    status:
      ok       目标模型在上游存在
      fallback 目标模型已下线，已降级到同上游的替代模型
      missing  目标模型不存在且无可用替代
      unknown  该上游尚未拉取到模型表
    额外返回 probe 字段：真实调用探测结果（ok / reason）。
    """
    if settings.AUTO_SYNC_MODELS:
        await sync_all_models()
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
    return {
        "object": "alias.health",
        "summary": counts,
        "aliases": health_map,
    }


@router.post("/v1/aliases/probe")
async def aliases_probe():
    """手动触发一次真实调用探测（会实际请求上游，消耗少量配额）。"""
    results = await probe_aliases()
    ok = sum(1 for r in results.values() if r.get("ok") == "true")
    return {
        "object": "alias.probe",
        "total": len(results),
        "usable": ok,
        "unusable": len(results) - ok,
        "results": results,
    }


@router.get("/v1/models")
async def list_models():
    """返回自有品牌模型名 + 各上游实际模型，前端下拉框直接用。

    探测失败的别名会被剔除，避免用户点到上游没有后端的模型。
    """
    models: List[dict] = []
    seen = set()
    allowed = set(usable_aliases())

    for alias, info in alias_table().items():
        if alias not in allowed:
            continue
        _, actual_model = effective_target(alias)
        models.append(
            {
                "id": alias,
                "object": "model",
                "owned_by": BRAND,
                "upstream": info["upstream"],
                "upstream_model": actual_model,
            }
        )
        seen.add(alias)

    if settings.AUTO_SYNC_MODELS:
        synced = await sync_all_models()
        # 筛选：默认只展示「别名引用到的模型 + 自有 dsh + 白名单静态上游」，
        # 不把上游全量目录搬上前台（用户点了用不了的模型更糟）。
        # FILTER_SYNCED_TO_ALIASES=false 可恢复全量展示。
        referenced = set()
        for _alias, target in settings.aliases.items():
            _prov, _mid = resolve_alias(_alias)
            if _mid:
                referenced.add(_mid)
        for up_name, ids in synced.items():
            up = registry.get(up_name)
            static = bool(up and getattr(up, "models_static", False))
            for mid in ids:
                if mid in seen:
                    continue
                if (settings.FILTER_SYNCED_TO_ALIASES and up_name != "dsh"
                        and not static and mid not in referenced):
                    continue
                seen.add(mid)
                models.append(
                    {
                        "id": mid,
                        "object": "model",
                        "owned_by": up_name,
                        "upstream": up_name,
                        "upstream_model": mid,
                    }
                )

    return {"object": "list", "data": models}


@router.get("/upstreams", response_model=List[UpstreamOut])
async def list_upstreams():
    out = []
    for up in enabled_upstreams():
        out.append(
            UpstreamOut(
                name=up.name,
                base_url=up.base_url,
                enabled=up.enabled,
                model_count=len(up.models),
                last_error=up.last_error,
            )
        )
    return out


@router.get("/health")
def health():
    return {
        "status": "ok",
        "upstreams": [
            {
                "name": up.name,
                "enabled": up.enabled,
                "has_key": bool(up.api_key),
                "base_url": up.base_url,
            }
            for up in enabled_upstreams()
        ],
        "daily_checkin_amount": settings.DAILY_CHECKIN_AMOUNT,
        "terms": settings.TERMS_TEXT,
        "terms_accepted_required": True,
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
    today_calls, today_cost = (
        db.query(func.count(UsageLog.id), func.coalesce(func.sum(UsageLog.cost), 0))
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
    return {
        "users": users,
        "active_keys": active_keys,
        "today": {
            "calls": today_calls or 0,
            "cost": float(today_cost or 0),
            "signins": signin_today,
        },
        "top_models_today": [{"alias": a or "(raw)", "calls": c} for a, c in top_models],
    }


@admin_router.get("/users")
def admin_users(
    db: Session = Depends(get_db), limit: int = 50, offset: int = 0
):
    rows = (
        db.query(User)
        .order_by(User.id.desc())
        .offset(max(offset, 0))
        .limit(min(limit, 200))
        .all()
    )
    return [
        {
            "id": u.id,
            "username": u.username,
            "email": u.email,
            "balance": float(u.balance),
            "is_active": u.is_active,
            "created_at": u.created_at.isoformat() if u.created_at else None,
        }
        for u in rows
    ]


@admin_router.post("/users/{user_id}/balance")
def admin_adjust_balance(
    user_id: int, data: dict, db: Session = Depends(get_db)
):
    """调整余额：body {"delta": 5} 加 5 元，负数扣减。"""
    try:
        delta = Decimal(str(data.get("delta")))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="delta 必须是数字")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.balance = Decimal(str(user.balance)) + delta
    db.commit()
    return {"id": user.id, "balance": float(user.balance)}


@admin_router.post("/users/{user_id}/status")
def admin_set_status(user_id: int, data: dict, db: Session = Depends(get_db)):
    """停用/启用账号：body {"is_active": false}。停用后登录与推理全部拒绝。"""
    is_active = bool(data.get("is_active", True))
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.is_active = is_active
    db.commit()
    return {"id": user.id, "is_active": user.is_active}


@admin_router.get("/usage")
def admin_usage(db: Session = Depends(get_db), limit: int = 100):
    rows = (
        db.query(UsageLog)
        .order_by(UsageLog.id.desc())
        .limit(min(limit, 500))
        .all()
    )
    return [
        {
            "id": r.id,
            "user_id": r.user_id,
            "alias": r.alias,
            "model": r.model,
            "upstream": r.upstream,
            "prompt_tokens": r.prompt_tokens,
            "completion_tokens": r.completion_tokens,
            "cost": float(r.cost),
            "ip_address": r.ip_address,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


app.include_router(admin_router)

# 静态站点板块
app.mount("/site", StaticFiles(directory="site", html=True), name="site")
app.mount("/static", StaticFiles(directory="app/static", html=True), name="static")


@app.get("/", response_class=HTMLResponse)
def index():
    with open("app/static/panel.html", encoding="utf-8") as f:
        html = f.read()
    html = html.replace("{{PREFIX}}", settings.API_PREFIX).replace("{{BRAND}}", BRAND)
    return HTMLResponse(content=html)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=settings.PROXY_PORT)
