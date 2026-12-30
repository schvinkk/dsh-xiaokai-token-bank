from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional

from pydantic import BaseModel, Field, field_serializer


class DecimalOut(BaseModel):
    """把 Decimal 安全转成 float 输出。"""

    @field_serializer("balance", "cost", "amount", "used", "quota", "balance_after", check_fields=False)
    def _ser(self, v, _info):
        if v is None:
            return None
        return float(v) if isinstance(v, Decimal) else v


class UserRegister(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    email: str = Field(min_length=5, max_length=128)
    password: str = Field(min_length=6, max_length=128)
    accept_terms: bool = False
    ref: str = ""


class ProfileUpdate(BaseModel):
    email: str = Field(min_length=5, max_length=128)


class PasswordChange(BaseModel):
    old_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)


class UserLogin(BaseModel):
    username: str
    password: str


class TokenOut(DecimalOut):
    api_key: Optional[str] = None
    prefix: str = ""
    user_id: int
    username: str
    terms: str = ""
    key_id: Optional[int] = None
    balance: Optional[float] = None
    expires_at: Optional[datetime] = None
    quota: Optional[float] = None
    allowed_models: str = ""
    access_token: str = ""
    token_type: str = "bearer"
    expires_in: int = 0
    key_created: bool = False


class UserOut(DecimalOut):
    id: int
    username: str
    email: str
    is_active: bool
    balance: float
    created_at: datetime

    class Config:
        from_attributes = True


class ApiKeyOut(DecimalOut):
    id: int
    prefix: str
    name: str
    is_active: bool
    created_at: datetime
    last_used: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    quota: Optional[float] = None
    used: float = 0.0
    allowed_models: str = ""

    class Config:
        from_attributes = True


class UsageOut(DecimalOut):
    id: int
    model: str
    alias: Optional[str] = None
    upstream: Optional[str] = None
    upstream_model: Optional[str] = None
    endpoint: str
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    cost: float
    latency_ms: Optional[int] = 0
    status: Optional[str] = "ok"
    request_id: Optional[str] = ""
    created_at: datetime

    class Config:
        from_attributes = True


class TransactionOut(DecimalOut):
    id: int
    kind: str
    amount: float
    balance_after: float
    note: str = ""
    created_at: datetime

    class Config:
        from_attributes = True


class SignInOut(DecimalOut):
    success: bool
    amount: float
    balance: float
    message: str
    streak: int = 0


class BalanceOut(DecimalOut):
    balance: float
    daily_checkin_amount: float
    price_in: float
    price_out: float
    signed_in_today: bool = False
    key_quota_total: Optional[float] = None
    key_quota_used: Optional[float] = None
    checkin_streak: int = 0
    checkin_month_count: int = 0
    checkin_dates: List[str] = []
    invite_bonus: float = 0.0


class UpstreamOut(BaseModel):
    name: str
    base_url: str
    enabled: bool
    model_count: int
    last_error: str = ""
    configured: bool = False
    reachable: Optional[bool] = None
    latency_ms: Optional[int] = None


class RedeemRequest(BaseModel):
    code: str = Field(min_length=1, max_length=64)


class KeyCreate(BaseModel):
    name: Optional[str] = Field(default="default", max_length=64)
    expires_in_days: Optional[int] = Field(default=None, ge=1, le=3650)
    quota: Optional[float] = Field(default=None, ge=0, le=1000000)
    allowed_models: Optional[str] = ""


class KeyPatch(BaseModel):
    name: Optional[str] = Field(default=None, max_length=64)
    is_active: Optional[bool] = None
    quota: Optional[float] = Field(default=None, ge=0, le=1000000)
    allowed_models: Optional[str] = None
    expires_in_days: Optional[int] = Field(default=None, ge=1, le=3650)


class RedeemCodeCreate(BaseModel):
    code: Optional[str] = None
    amount: float = Field(gt=0, le=100000)
    max_uses: int = Field(default=1, ge=1, le=100000)
    expires_in_days: Optional[int] = Field(default=None, ge=1, le=3650)
    note: str = Field(default="", max_length=160)


class RedeemCodeBatchCreate(BaseModel):
    count: int = Field(default=5, ge=1, le=100)
    amount: float = Field(gt=0, le=100000)
    max_uses: int = Field(default=1, ge=1, le=100000)
    expires_in_days: Optional[int] = Field(default=None, ge=1, le=3650)
    note: str = Field(default="", max_length=160)
    prefix: str = Field(default="XK", max_length=12)


class AdminBalanceAdjust(BaseModel):
    delta: float
    note: str = "管理员调账"


class AdminStatusUpdate(BaseModel):
    is_active: bool


class ChatCompletionRequest(BaseModel):
    model: str
    messages: List[Any]
    temperature: Optional[float] = 0.7
    max_tokens: Optional[int] = None
    stream: Optional[bool] = False
    reasoning_effort: Optional[str] = None

    model_config = {"extra": "allow"}