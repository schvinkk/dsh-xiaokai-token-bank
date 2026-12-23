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
    prompt_tokens: Mapped[int] = mapped_column(default=0)
    completion_tokens: Mapped[int] = mapped_column(default=0)
    total_tokens: Mapped[int] = mapped_column(default=0)
    cost: Mapped[float] = mapped_column(sa.Numeric(12, 6), default=0.0)
    ip_address: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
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
