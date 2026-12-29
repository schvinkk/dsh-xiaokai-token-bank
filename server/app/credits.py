from datetime import date
from decimal import Decimal

from sqlalchemy import update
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
    db.execute(
        update(User)
        .where(User.id == user_id)
        .values(balance=User.balance + _dec(amount))
    )
    db.commit()
    user = db.query(User).filter(User.id == user_id).first()
    return _dec(user.balance) if user else Decimal("0")


def deduct_balance(db: Session, user_id: int, amount) -> bool:
    """原子扣费：单条 UPDATE 带 balance >= amount 条件，
    并发请求下余额不足只会有一边成功，不会超扣。"""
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
