import json
from typing import Dict, List

from pydantic_settings import BaseSettings, SettingsConfigDict


# 自有品牌前缀：前台只暴露 xkb-* 模型名，不暴露第三方原始名
BRAND = "xkb"

# 别名表：前台模型名 -> 上游模型
# 目标写法 "provider@model"，provider 为内置上游名；不带 @ 时按模型 ID 自动匹配上游
# 每个品牌模型都映射到对应厂商的当前主流旗舰/主力型号，不做低端降级
BUILTIN_ALIASES: Dict[str, str] = {
    # ---- OpenAI 系（旗舰 / 主力 / 轻量）----
    f"{BRAND}-gpt-5": "nvidia@nvidia/nemotron-3-ultra-550b-a55b",
    f"{BRAND}-gpt-5-mini": "nvidia@nvidia/nemotron-3.5-lightning-30b-a3b",
    f"{BRAND}-gpt-5-nano": "nvidia@nvidia/nemotron-3.5-bolt-e4b",
    f"{BRAND}-o3": "nvidia@nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    # ---- AMD Token Factory 系（实测可用白名单里的）----
    f"{BRAND}-deepseek-flash": "amd@DeepSeek-V4.1-Flash",
    f"{BRAND}-glm-flash": "amd@GLM-5.3-Flash",
    f"{BRAND}-qwen-flash": "amd@Qwen3.8-Flash-Next",
    f"{BRAND}-minicpm-v": "amd@MiniCPM-V-4.7-35B-A3B",
    # ---- Anthropic 系 ----
    f"{BRAND}-claude-opus-4-5": "nvidia@moonshotai/kimi-k3.1-pro",
    f"{BRAND}-claude-sonnet-4-5": "nvidia@nvidia/nemotron-3-ultra-550b-a55b",
    f"{BRAND}-claude-haiku-4-5": "nvidia@nvidia/nemotron-3.5-lightning-30b-a3b",
    # ---- DeepSeek 系 ----
    f"{BRAND}-deepseek-chat": "nvidia@nvidia/nemotron-3-ultra-550b-a55b",
    f"{BRAND}-deepseek-reasoner": "nvidia@nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    f"{BRAND}-deepseek-coder": "nvidia@qwen/qwen4-35b-a3b",
    # ---- 智谱 GLM 系 ----
    f"{BRAND}-glm-4.6": "nvidia@z-ai/glm-5.3-flash",
    f"{BRAND}-glm-4.7": "nvidia@z-ai/glm-5.3-flash",
    f"{BRAND}-glm-4.5-air": "nvidia@nvidia/nemotron-3.5-lightning-30b-a3b",
    # ---- 千问系 ----
    f"{BRAND}-qwen3-max": "nvidia@qwen/qwen4-35b-a3b",
    f"{BRAND}-qwen3-235b": "nvidia@qwen/qwen4-35b-a3b",
    f"{BRAND}-qwen3-coder": "nvidia@poolside/laguna-xs-2.1",
    # ---- Google 系 ----
    f"{BRAND}-gemini-3-pro": "nvidia@nvidia/nemotron-3.5-super-vl-120b-a12b",
    f"{BRAND}-gemini-2.5-pro": "nvidia@nvidia/nemotron-3.5-super-vl-120b-a12b",
    f"{BRAND}-gemini-2.5-flash": "nvidia@google/gemma-3-12b-it",
    # ---- 其他厂商主流 ----
    f"{BRAND}-kimi-k2": "nvidia@moonshotai/kimi-k3.1-pro",
    f"{BRAND}-minimax-m2": "nvidia@minimaxai/minimax-m3.1-flash",
    f"{BRAND}-step-3": "nvidia@stepfun-ai/step-5-preview",
    f"{BRAND}-llama-4-405b": "nvidia@nvidia/nemotron-3-ultra-550b-a55b",
    f"{BRAND}-llama-3.3-70b": "nvidia@nvidia/nemotron-3.5-lightning-30b-a3b",
    # ---- 推理 / 多模态 / 代码补充位 ----
    f"{BRAND}-cosmos-reason": "nvidia@nvidia/cosmos-reason2-8b",
    f"{BRAND}-inkling-mini": "nvidia@thinkingmachines/inkling-2-mini",
    f"{BRAND}-inkling-small": "nvidia@thinkingmachines/inkling-2-small",
    f"{BRAND}-perplexity-decider": "nvidia@perplexity-ai/pplx-decider-v1.3",
    f"{BRAND}-translate": "nvidia@nvidia/riva-translate-4b-instruct-v2",
    f"{BRAND}-gemma-3": "nvidia@google/gemma-3-12b-it",
    # ---- 自家本地 DSH 网关上的模型（走本机路由）----
    f"{BRAND}-local-chat": "dsh@deepseek-account/deepseek-chat",
    f"{BRAND}-local-reasoner": "dsh@deepseek-account/deepseek-reasoner",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    PROXY_PORT: int = 8000
    SECRET_KEY: str = "dev-secret-change-me"
    # sqlite:///./proxy.db 或 postgresql+psycopg://user:pass@host:5432/postgres
    DATABASE_URL: str = "sqlite:///./proxy.db"
    API_PREFIX: str = "/ai"
    CORS_ORIGINS: str = "*"
    AUTO_SYNC_MODELS: bool = True

    # ---- 上游 1：NVIDIA（第三方 API，Key 从环境注入）----
    NVIDIA_BASE_URL: str = "https://integrate.api.nvidia.com/v1"
    # Secrets must come from the environment (or .env), never from source control.
    NVIDIA_API_KEY: str = ""
    NVIDIA_ENABLED: bool = True
    NVIDIA_SUPPORTS_REASONING: bool = False
    NVIDIA_SUPPORTS_STREAM_USAGE: bool = True

    # ---- 上游 2：DSH Model Gateway（你自己的电脑当服务器，局域网/公网可达）----
    DSH_BASE_URL: str = "http://127.0.0.1:8787/v1"
    DSH_API_KEY: str = ""
    DSH_ENABLED: bool = True
    DSH_SUPPORTS_REASONING: bool = True
    DSH_SUPPORTS_STREAM_USAGE: bool = False

    # ---- 上游 3：DeepSeek 官方 ----
    DEEPSEEK_BASE_URL: str = "https://api.deepseek.com/v1"
    DEEPSEEK_API_KEY: str = ""
    DEEPSEEK_ENABLED: bool = True
    DEEPSEEK_SUPPORTS_REASONING: bool = False
    DEEPSEEK_SUPPORTS_STREAM_USAGE: bool = True

    # ---- 上游 4：智谱 GLM ----
    ZHIPU_BASE_URL: str = "https://open.bigmodel.cn/api/paas/v4"
    ZHIPU_API_KEY: str = ""
    ZHIPU_ENABLED: bool = True
    ZHIPU_SUPPORTS_REASONING: bool = False
    ZHIPU_SUPPORTS_STREAM_USAGE: bool = True

    # ---- 上游 6：AMD Radeon Cloud Token Factory（rc- Key，OpenAI 兼容）----
    AMD_BASE_URL: str = "https://developer.amd.com.cn/radeon/api/v1"
    AMD_API_KEY: str = ""
    AMD_ENABLED: bool = True
    AMD_SUPPORTS_REASONING: bool = False
    AMD_SUPPORTS_STREAM_USAGE: bool = True
    # 2026-12-22 实测可用的聊天模型白名单（Key 能调的全部 16 个里筛出来的）：
    # 剔除路由/辅助模型（Clef、d3、d3-flash，非聊天）、嵌入模型（Qwen3-Embedding-8B）、
    # 超时的 Gemma-4-31B-IT。用户要求：不要全上，只上有用的可以用的。
    AMD_MODELS: str = (
        "DeepSeek-V4.1-Flash,DeepSeek-V4-Flash,GLM-5.3-Flash,Hy4-flash,"
        "MiMo-V2.6-Flash,MiniCPM5-2B,MiniCPM-V-4.7-1B,MiniCPM-V-4.7-35B-A3B,"
        "Qwen3.8-27B,Qwen3.8-Flash-Next,Qwen4-35B-A3B"
    )
    # 模型筛选：非空时，同步到的上游模型只保留在名单里的（逗号分隔，支持 * 通配）；
    # 空 = 不过滤。用于控制前台模型列表只出现「有用的可以用的」。
    MODEL_ALLOWLIST: str = ""
    # 默认筛选：只展示别名引用到的模型 + 自有 dsh + 白名单静态上游；false = 全量展示
    FILTER_SYNCED_TO_ALIASES: bool = True

    # ---- 上游 5：阿里千问 DashScope ----
    QWEN_BASE_URL: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    QWEN_API_KEY: str = ""
    QWEN_ENABLED: bool = True
    QWEN_SUPPORTS_REASONING: bool = False
    QWEN_SUPPORTS_STREAM_USAGE: bool = True

    # ---- 额外上游（JSON 数组），格式：
    # [{"name":"xxx","base_url":"https://.../v1","api_key":"...","enabled":true,
    #   "supports_reasoning":false,"supports_stream_usage":true,
    #   "price_in":0.002,"price_out":0.008}]
    EXTRA_UPSTREAMS: str = ""

    # ---- 别名覆盖（JSON 对象），会覆盖内置别名 ----
    MODEL_MAP_JSON: str = ""

    # ---- 路由策略 ----
    # 别名目标模型在上游消失时，是否自动降级到该上游最接近的可用模型
    FALLBACK_ON_MODEL_MISS: bool = True
    # 启动时对每个别名做一次真实调用探测（发 1 token 的最小请求），
    # 探测失败的别名自动从可用列表剔除，避免用户点到 404 的模型
    PROBE_ALIASES_ON_STARTUP: bool = True
    # 探测超时（秒）
    PROBE_TIMEOUT_SECONDS: float = 25.0
    # 上游失败（5xx / 超时 / 连不上）时是否自动切换到下一个可用上游重试
    UPSTREAM_FAILOVER: bool = True
    # 单个请求最多尝试几个上游
    MAX_UPSTREAM_ATTEMPTS: int = 3
    # 重试间隔（秒），用于上游过载退避
    RETRY_BACKOFF_SECONDS: float = 1.5

    # ---- 限流 ----
    # 每个 API Key 每分钟最多请求数，0 = 不限
    RATE_LIMIT_PER_MIN: int = 30
    # 单用户并发请求上限，0 = 不限
    MAX_CONCURRENT_PER_USER: int = 3

    # ---- 上游请求 ----
    # 转发到上游的总超时（秒），长生成场景可调大
    UPSTREAM_TIMEOUT_SECONDS: float = 180.0

    # ---- 管理接口 ----
    # 为空则管理端点全部隐藏；非空时用 X-Admin-Key 头访问 /admin/*
    ADMIN_KEY: str = ""

    # ---- 计费 ----
    DEFAULT_PRICE_IN: float = 0.002   # 元 / 1K input tokens
    DEFAULT_PRICE_OUT: float = 0.008  # 元 / 1K output tokens
    MIN_CHARGE: float = 0.001
    DAILY_CHECKIN_AMOUNT: float = 1.0
    NEW_USER_BONUS: float = 0.0
    INVITE_BONUS: float = 0.5
    MAX_TOKENS_ESTIMATE: int = 2048
    # 服务条款：仅供学习参考与个人测试，禁止盈利性 / 商业性 / 转售用途
    TERMS_TEXT: str = (
        "本服务仅供学习参考与个人测试使用，禁止用于任何盈利性、商业性或批量转售用途。"
        "禁止将本服务包装成付费产品、对外转售 Key、或以任何形式从中获利。"
        "站长保留随时停用违规账号与 Key 的权利。"
    )

    @property
    def cors_origins(self) -> List[str]:
        raw = (self.CORS_ORIGINS or "*").strip()
        if raw.startswith("["):
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                return ["*"]
        if raw == "*":
            return ["*"]
        return [x.strip() for x in raw.split(",") if x.strip()]

    @property
    def aliases(self) -> Dict[str, str]:
        table = dict(BUILTIN_ALIASES)
        raw = (self.MODEL_MAP_JSON or "").strip()
        if raw:
            try:
                table.update(json.loads(raw))
            except json.JSONDecodeError:
                pass
        return table

    @property
    def extra_upstreams(self) -> List[dict]:
        raw = (self.EXTRA_UPSTREAMS or "").strip()
        if not raw:
            return []
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            return []
        return data if isinstance(data, list) else []


settings = Settings()
