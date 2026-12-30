# Architecture

## Distribution model

The repository is a pnpm monorepo distributed as one DSH Bundle package. The root package.json declares cordis.patch.yml, the root plugin entry and the supported DSH / Node engine range. The bundle patch inserts the plugin row and injects the DSH llm service.

## Runtime components

### DSH Host Plugin — packages/dsh-plugin

Exports the Cordis plugin name, inject and apply(ctx) entry. On activation it:
1. Loads environment configuration and validates both independent secrets.
2. Starts the Adapter Bridge.
3. Starts Gateway Core after the Adapter is listening.
4. Closes both servers when the DSH plugin effect is disposed.

### Adapter Bridge — packages/dsh-adapter

Runs in the DSH host process. It calls the current DSH LLM runtime contract:
- ctx.llm.listProviders()
- ctx.llm.listModels(provider)
- ctx.llm.stream(options)

It converts model catalog entries, request messages and streaming chunks into the Gateway's canonical contracts. The internal HTTP bridge is loopback-only by default and protected by a dedicated Bearer token.

Internal routes:
- GET /internal/health
- GET /internal/models
- POST /internal/generate — NDJSON stream

### Gateway Core — packages/gateway-core

Runs in the same DSH process but as an independent HTTP server. It authenticates callers, validates supported request fields, maps OpenAI / Anthropic requests to canonical messages, and converts normalized events to public responses.

It exposes startGatewayServer(config) so the DSH plugin can own its lifecycle. The CLI entry remains available for standalone development.

### Shared Contracts — packages/shared

Defines canonical messages, tool calls, model descriptors, adapter interfaces and normalized events. DSH-specific message types stay in the adapter package.

## Request lifecycle

1. Client sends an authenticated OpenAI- or Anthropic-shaped request.
2. Gateway validates the model ID and supported request parameters.
3. Gateway posts a canonical request to the local Adapter Bridge.
4. Adapter calls DSH Runtime ctx.llm.stream with provider, model, messages, tools and AbortSignal.
5. DSH performs the actual upstream request using its configured Provider integration.
6. Adapter normalizes DSH block, delta, usage and finish events to NDJSON.
7. Gateway maps the event stream to OpenAI SSE or Anthropic SSE, or assembles a non-stream response.

## Trust boundaries

- Client → Gateway: Gateway API Key.
- Gateway → Adapter: a separate Adapter token.
- Adapter → DSH: in-process host API.
- DSH → upstream provider: entirely managed by DSH.

The Gateway never stores provider credentials and does not execute model-requested tools. Tool calls are protocol data returned to the calling client/agent.

## Compatibility constraints

The adapter is written against the currently documented DSH 0.3.x LLM shape: provider/model catalog entries, identity-bearing durable messages, identity-free user request inputs, content blocks, and a terminal finish reason object. Runtime API shape and plugin lifecycle still require end-to-end validation against the exact DSH build being used.

## Deliberate limitations

Image/file inputs are rejected rather than silently discarded until they can be translated through DSH's durable attachment service. Provider-specific fields not represented in the DSH-neutral GenerateOptions are either rejected or omitted only where the API default is equivalent. Rate limiting, retry policy, TLS termination and remote access controls are deployment responsibilities in this Alpha release.

---

## 中转站后端与门户（v2.0 Signal Desk）

`server/` 是与插件并列的第二种形态：独立部署的多用户 API 平台，依然复用同一组 `xkb-*` 品牌别名与 OpenAI / Anthropic 双协议输出。

### 组件

- **FastAPI 应用（`server/app/main.py`）**：挂载在 `API_PREFIX`（默认 `/ai`）。包含账号、API Key、签到 / 邀请 / 兑换码、额度流水、用量汇总与导出、管理后台，以及 `/v1/chat/completions`、`/v1/messages`、`/v1/models`、`/v1/catalog` 等模型接口。
- **鉴权层（`sessions.py` + `get_current_key`）**：同时接受 7 天会话令牌 `xkb_sess_*`（HMAC 签名，携带用户 ID、密码指纹、签发 / 过期时间与 JTI）和 `sk_proxy_*` API Key（数据库仅存哈希）。修改密码会改变密码指纹，使旧会话令牌立即失效；API Key 不依赖密码指纹，不受影响。
- **代理与计费（`proxy.py` + `credits.py`）**：按模型别名选择上游，失败自动切换；流式 / 非流式统一结算，余额与 Key 额度使用条件更新原子扣减，余额不足返回 402；响应头输出请求 ID、上游、成本与剩余余额。
- **运行时设置（`runtime.py` + `llm_settings` 表）**：价格、签到额度、新用户赠送、邀请奖励、站名、公告、条款与注册开关以环境变量为默认值；管理后台保存后写入 `llm_settings`，加载时优先使用数据库值。
- **门户（`server/site/`）**：零构建单页应用（`index.html` + `css/style.css` + `js/app.js`），不依赖任何外部 CDN；深浅主题与移动端底部导航；`embed.html?embed=1` 供主站 iframe 嵌入。

### 请求路径

1. 浏览器打开门户，加载静态资源并读取 `/health`、`/v1/catalog` 等公开信息；登录后保存 `access_token` 到本地。
2. 在线对话向 `/v1/chat/completions` 发送请求，携带会话令牌；后端选择该用户最早创建且可用的 API Key 做额度 / 白名单校验后转发上游。
3. 外部客户端使用 `sk_proxy_*` API Key 调用同一组 `/v1/*` 接口。
4. 每次调用写入用量账本（模型、Token、成本、延迟、状态、请求 ID），同时用于账户用量分析与管理后台统计。

### 数据表（PostgreSQL / SQLite）

- `llm_users`、`llm_api_keys`、`llm_transactions`、`llm_usage_logs`、`llm_signin_logs`、`llm_redeem_codes`
- `llm_referrals`（v2.0 新增：邀请人、被邀请人、奖励金额、时间）
- `llm_settings`（运行时系统设置键值）

SQLite 首次启动自动建表，升级时 `database.py` 会补齐增量列并创建缺失的新表；PostgreSQL 可执行 `server/app/supabase_migration.sql`。
