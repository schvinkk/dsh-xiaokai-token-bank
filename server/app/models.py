import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship
from datetime import datetime

from app.database import Base


class User(Base):
    __tablename__ = "llm_users"
    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    username: Mapped[str] = mapped_column(sa.String(64), unique=True, index=True, nullable=False)
    email: Mapped[str] = mapped_column(sa.String(128), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(default=True)
    balance: Mapped[float] = mapped_column(sa.Numeric(12, 6), default=0.0)
    created_at: Mapped[datetime] = mapped_column(default=datetime.utcnow)

    api_keys: Mapped[list["ApiKey"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    usage_logs: Mapped[list["UsageLog"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    signin_logs: Mapped[list["SignInLog"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    transactions: Mapped[list["Transaction"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class ApiKey(Base):
    __tablename__ = "llm_api_keys"
    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        sa.ForeignKey("llm_users.id"), index=True, nullable=False
    )
    key_hash: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    prefix: Mapped[str] = mapped_column(sa.String(12), nullable=False)
    name: Mapped[str] = mapped_column(sa.String(64), default="default")
    is_active: Mapped[bool] = mapped_column(default=True)
    last_used: Mapped[datetime | None] = mapped_column(default=None)
    created_at: Mapped[datetime] = mapped_column(default=datetime.utcnow)
    expires_at: Mapped[datetime | None] = mapped_column(default=None)
    # 额度上限（元）；None = 仅受账户余额限制。used = 该 Key 累计消费。
    quota: Mapped[float | None] = mapped_column(sa.Numeric(12, 6), nullable=True, default=None)
    used: Mapped[float] = mapped_column(sa.Numeric(12, 6), default=0.0)
    # 允许的模型名，逗号分隔；空 = 不限制
    allowed_models: Mapped[str] = mapped_column(sa.Text, default="")

    user: Mapped["User"] = relationship(back_populates="api_keys")
    usage_logs: Mapped[list["UsageLog"]] = relationship(
        back_populates="api_key", cascade="all, delete-orphan"
    )


class UsageLog(Base):
    __tablename__ = "llm_usage_logs"
    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        sa.ForeignKey("llm_users.id"), index=True, nullable=False
    )
    api_key_id: Mapped[int] = mapped_column(
        sa.ForeignKey("llm_api_keys.id"), index=True, nullable=False
    )
    model: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    endpoint: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    alias: Mapped[str] = mapped_column(sa.String(128), default="")
    upstream: Mapped[str] = mapped_column(sa.String(64), default="")
    upstream_model: Mapped[str] = mapped_column(sa.String(160), default="")
    prompt_tokens: Mapped[int] = mapped_column(default=0)
    completion_tokens: Mapped[int] = mapped_column(default=0)
    total_tokens: Mapped[int] = mapped_column(default=0)
    cost: Mapped[float] = mapped_column(sa.Numeric(12, 6), default=0.0)
    ip_address: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    latency_ms: Mapped[int] = mapped_column(default=0)
    status: Mapped[str] = mapped_column(sa.String(16), default="ok")
    request_id: Mapped[str] = mapped_column(sa.String(64), default="")
    created_at: Mapped[datetime] = mapped_column(default=datetime.utcnow)

    user: Mapped["User"] = relationship(back_populates="usage_logs")
    api_key: Mapped["ApiKey"] = relationship(back_populates="usage_logs")


class SignInLog(Base):
    __tablename__ = "llm_signin_logs"
    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        sa.ForeignKey("llm_users.id"), index=True, nullable=False
    )
    amount: Mapped[float] = mapped_column(sa.Numeric(12, 6), default=0.0)
    created_at: Mapped[datetime] = mapped_column(default=datetime.utcnow)

    user: Mapped["User"] = relationship(back_populates="signin_logs")


class Transaction(Base):
    """额度流水：签到 / 兑换 / 调用扣费 / 管理员调账。"""

    __tablename__ = "llm_transactions"
    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        sa.ForeignKey("llm_users.id"), index=True, nullable=False
    )
    kind: Mapped[str] = mapped_column(sa.String(24), nullable=False)  # signin|redeem|usage|admin|bonus
    amount: Mapped[float] = mapped_column(sa.Numeric(12, 6), default=0.0)  # 正=入账，负=扣费
    balance_after: Mapped[float] = mapped_column(sa.Numeric(12, 6), default=0.0)
    note: Mapped[str] = mapped_column(sa.String(255), default="")
    created_at: Mapped[datetime] = mapped_column(default=datetime.utcnow)

    user: Mapped["User"] = relationship(back_populates="transactions")


class RedeemCode(Base):
    __tablename__ = "llm_redeem_codes"
    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    code: Mapped[str] = mapped_column(sa.String(64), unique=True, index=True, nullable=False)
    amount: Mapped[float] = mapped_column(sa.Numeric(12, 6), default=0.0)
    max_uses: Mapped[int] = mapped_column(default=1)
    used_count: Mapped[int] = mapped_column(default=0)
    enabled: Mapped[bool] = mapped_column(default=True)
    note: Mapped[str] = mapped_column(sa.String(160), default="")
    expires_at: Mapped[datetime | None] = mapped_column(default=None)
    created_at: Mapped[datetime] = mapped_column(default=datetime.utcnow)


class Referral(Base):
    """邀请关系：记录谁邀请了谁以及发放的奖励金额。"""

    __tablename__ = "llm_referrals"
    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    inviter_id: Mapped[int] = mapped_column(
        sa.ForeignKey("llm_users.id"), index=True, nullable=False
    )
    invitee_id: Mapped[int] = mapped_column(
        sa.ForeignKey("llm_users.id"), unique=True, index=True, nullable=False
    )
    bonus: Mapped[float] = mapped_column(sa.Numeric(12, 6), default=0.0)
    created_at: Mapped[datetime] = mapped_column(default=datetime.utcnow)


class SystemSetting(Base):
    __tablename__ = "llm_settings"
    key: Mapped[str] = mapped_column(sa.String(64), primary_key=True)
    value: Mapped[str] = mapped_column(sa.Text, default="")
    updated_at: Mapped[datetime] = mapped_column(default=datetime.utcnow, onupdate=datetime.utcnow)