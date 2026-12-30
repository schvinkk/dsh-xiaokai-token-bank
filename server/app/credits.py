from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Optional

from sqlalchemy import or_, update
from sqlalchemy.orm import Session

from app.models import ApiKey, SignInLog, Transaction, User
from app.runtime import get_runtime


def _dec(v) -> Decimal:
    return Decimal(str(v if v is not None else 0))


def get_user_balance(db: Session, user_id: int) -> Decimal:
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return Decimal("0")
    return _dec(user.balance)


def add_balance(db: Session, user_id: int, amount, kind: str = "admin", note: str = "", commit: bool = True) -> Decimal:
    db.execute(
        update(User)
        .where(User.id == user_id)
        .values(balance=User.balance + _dec(amount))
    )
    if commit:
        db.flush()
        user = db.query(User).filter(User.id == user_id).first()
        bal = _dec(user.balance) if user else Decimal("0")
        db.add(Transaction(user_id=user_id, kind=kind, amount=_dec(amount), balance_after=bal, note=note[:255]))
        db.commit()
        return bal
    return Decimal("0")


def deduct_balance(db: Session, user_id: int, amount) -> bool:
    """原子扣费：单条 UPDATE 带 balance >= amount 条件，并发下不会超扣。"""
    cost = _dec(amount)
    result = db.execute(
        update(User)
        .where(User.id == user_id, User.balance >= cost)
        .values(balance=User.balance - cost)
    )
    if result.rowcount == 0:
        db.rollback()
        return False
    db.commit()
    return True


def _utc_today():
    return datetime.utcnow().date()


def signin_stats(db: Session, user_id: int) -> dict:
    """签到统计：连续天数、本月签到日期、是否今日已签。"""
    rows = db.query(SignInLog).filter(SignInLog.user_id == user_id).order_by(SignInLog.created_at.asc()).all()
    days = sorted({r.created_at.date() for r in rows})
    day_set = set(days)
    today = _utc_today()
    signed_today = today in day_set
    cursor = today if signed_today else today - timedelta(days=1)
    streak = 0
    while cursor in day_set:
        streak += 1
        cursor = cursor - timedelta(days=1)
    month_prefix = today.strftime("%Y-%m")
    month_dates = [d.isoformat() for d in days if d.strftime("%Y-%m") == month_prefix]
    return {
        "signed_in_today": signed_today,
        "checkin_streak": streak,
        "checkin_month_count": len(month_dates),
        "checkin_dates": month_dates,
        "total_days": len(days),
    }


def can_signin_today(db: Session, user_id: int) -> bool:
    return not signin_stats(db, user_id)["signed_in_today"]


def signin(db: Session, user_id: int):
    """每日签到，返回 SignInOut。"""
    from app.schemas import SignInOut

    if not can_signin_today(db, user_id):
        user = db.query(User).filter(User.id == user_id).first()
        stats = signin_stats(db, user_id)
        return SignInOut(
            success=False,
            amount=0.0,
            balance=float(_dec(user.balance) if user else 0),
            message="今天已经签过到了，明天再来",
            streak=stats["checkin_streak"],
        )

    amount = Decimal(str(get_runtime().get("daily_checkin_amount", 0)))
    db.add(SignInLog(user_id=user_id, amount=amount))
    db.flush()
    balance = add_balance(db, user_id, amount, kind="signin", note="每日签到", commit=False)
    db.flush()
    user = db.query(User).filter(User.id == user_id).first()
    bal = _dec(user.balance) if user else Decimal("0")
    db.add(Transaction(user_id=user_id, kind="signin", amount=amount, balance_after=bal, note="每日签到"))
    db.commit()
    stats = signin_stats(db, user_id)
    return SignInOut(
        success=True,
        amount=float(amount),
        balance=float(bal),
        message=f"签到成功，获得 {float(amount):g} 元额度",
        streak=stats["checkin_streak"],
    )


def charge_and_record(
    db: Session,
    *,
    user_id: int,
    key_id: int,
    cost,
    model: str,
    endpoint: str,
    alias: str,
    upstream: str,
    upstream_model: str,
    prompt_tokens: int,
    completion_tokens: int,
    total_tokens: int,
    ip_address: Optional[str],
    latency_ms: int = 0,
    request_id: str = "",
    status: str = "ok",
) -> tuple[bool, str, float]:
    """原子扣费（账户余额 + Key 额度/已用）并写用量流水与账本。

    返回 (success, reason, balance_after)。所有写操作在一个事务中完成。
    """
    from app.models import UsageLog

    cost_d = _dec(cost)
    # 1) Key 额度原子校验（quota 为空表示不限）
    key_res = db.execute(
        update(ApiKey)
        .where(
            ApiKey.id == key_id,
            ApiKey.is_active == True,  # noqa: E712
            or_(ApiKey.quota.is_(None), ApiKey.used + cost_d <= ApiKey.quota),
        )
        .values(used=ApiKey.used + cost_d)
    )
    if key_res.rowcount == 0:
        db.rollback()
        return False, "key_quota_exceeded", 0.0
    # 2) 用户余额原子校验
    user_res = db.execute(
        update(User)
        .where(User.id == user_id, User.balance >= cost_d)
        .values(balance=User.balance - cost_d)
    )
    if user_res.rowcount == 0:
        db.rollback()
        return False, "insufficient_balance", 0.0
    user = db.query(User).filter(User.id == user_id).first()
    bal = _dec(user.balance) if user else Decimal("0")
    db.add(
        UsageLog(
            user_id=user_id,
            api_key_id=key_id,
            model=model,
            endpoint=endpoint,
            alias=alias,
            upstream=upstream,
            upstream_model=upstream_model,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
            cost=cost_d,
            ip_address=ip_address,
            latency_ms=latency_ms,
            status=status,
            request_id=request_id,
        )
    )
    if cost_d > 0:
        db.add(
            Transaction(
                user_id=user_id,
                kind="usage",
                amount=-cost_d,
                balance_after=bal,
                note=f"{model} · {prompt_tokens}+{completion_tokens} tokens",
            )
        )
    db.commit()
    return True, "", float(bal)