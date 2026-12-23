from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional

from pydantic import BaseModel, Field, field_serializer


class DecimalOut(BaseModel):
    """把 Decimal 安全转成 float 输出。"""

    @field_serializer("balance", "cost", "amount", check_fields=False)
    def _ser(self, v, _info):
        return float(v) if isinstance(v, Decimal) else v


class UserRegister(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    email: str = Field(min_length=5, max_length=128)
    password: str = Field(min_length=6, max_length=128)
    # 必须显式接受服务条款（仅供学习参考、禁止盈利性使用）
    accept_terms: bool = False


class UserLogin(BaseModel):
    username: str
    password: str


class TokenOut(BaseModel):
    api_key: str
    prefix: str
    user_id: int
    username: str
    terms: str = ""


class UserOut(DecimalOut):
    id: int
    username: str
    email: str
    is_active: bool
    balance: float
    created_at: datetime

    class Config:
        from_attributes = True


class ApiKeyOut(BaseModel):
    id: int
    prefix: str
    name: str
    is_active: bool
    created_at: datetime
    last_used: Optional[datetime] = None

    class Config:
        from_attributes = True


class UsageOut(DecimalOut):
    id: int
    model: str
    alias: Optional[str] = None
    upstream: Optional[str] = None
    endpoint: str
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    cost: float
    created_at: datetime

    class Config:
        from_attributes = True


class SignInOut(DecimalOut):
    success: bool
    amount: float
    balance: float
    message: str


class BalanceOut(BaseModel):
    balance: float
    daily_checkin_amount: float
    price_in: float
    price_out: float


class UpstreamOut(BaseModel):
    name: str
    base_url: str
    enabled: bool
    model_count: int
    last_error: str = ""


class ChatCompletionRequest(BaseModel):
    model: str
    messages: List[Any]
    temperature: Optional[float] = 0.7
    max_tokens: Optional[int] = None
    stream: Optional[bool] = False
    reasoning_effort: Optional[str] = None

    model_config = {"extra": "allow"}
