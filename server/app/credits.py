from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.config import settings
from app.models import SignInLog, User


def _dec(v) -> Decimal:
    return Decimal(str(v))


def get_user_balance(db: Session, user_id: int) -> Decimal:
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return Decimal("0")
    return _dec(user.balance)


def add_balance(db: Session, user_id: int, amount) -> Decimal:
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return Decimal("0")
    user.balance = _dec(user.balance) + _dec(amount)
    db.commit()
    db.refresh(user)
    return _dec(user.balance)


def deduct_balance(db: Session, user_id: int, amount) -> bool:
    """原子扣费：余额不足返回 False，不改动余额。"""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return False
    cost = _dec(amount)
    if _dec(user.balance) < cost:
        return False
    user.balance = _dec(user.balance) - cost
    db.commit()
    return True


def can_signin_today(db: Session, user_id: int) -> bool:
    """按自然日判重：只查最近一条签到记录，比对日期。"""
    today = date.today()
    log = (
        db.query(SignInLog)
        .filter(SignInLog.user_id == user_id)
        .order_by(SignInLog.created_at.desc())
        .first()
    )
    if not log:
        return True
    return log.created_at.date() != today


def signin(db: Session, user_id: int):
    """每日签到，返回 (success, amount, balance, message)。"""
    from app.schemas import SignInOut

    if not can_signin_today(db, user_id):
        user = db.query(User).filter(User.id == user_id).first()
        return SignInOut(
            success=False,
            amount=0.0,
            balance=float(_dec(user.balance) if user else 0),
            message="今天已经签过到了，明天再来",
        )

    amount = settings.DAILY_CHECKIN_AMOUNT
    log = SignInLog(user_id=user_id, amount=_dec(amount))
    db.add(log)
    balance = add_balance(db, user_id, amount)
    return SignInOut(
        success=True,
        amount=float(amount),
        balance=float(balance),
        message=f"签到成功，获得 {amount} 元额度",
    )
