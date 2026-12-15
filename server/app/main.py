from datetime import datetime, timedelta
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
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
from app.credits import deduct_balance, get_user_balance, signin
from app.database import SessionLocal, get_db, init_db
from app.models import ApiKey, UsageLog, User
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
        for up_name, ids in synced.items():
            for mid in ids:
                if mid in seen:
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
