# API Reference

Base URL: http://127.0.0.1:8787. All routes except the minimal liveness endpoint require a Gateway API Key. Accepted forms:

~~~http
Authorization: Bearer YOUR_GATEWAY_API_KEY
x-api-key: YOUR_GATEWAY_API_KEY
~~~

## GET /health

Unauthenticated liveness probe. Returns {"status":"ok"} and intentionally does not disclose provider/model details.

## GET /ready

Authenticated readiness probe. Returns Adapter health, provider count and discovered model count. Returns HTTP 503 when the Adapter Bridge is unavailable.

## GET /v1/models

Returns DSH-discovered models, excluding IDs in HIDDEN_MODELS.

~~~json
{
  "object": "list",
  "data": [
    {
      "id": "provider/model-id",
      "object": "model",
      "created": 0,
      "owned_by": "provider",
      "name": "Display name"
    }
  ]
}
~~~

Use the exact returned id in generation requests. Provider qualification prevents collisions between providers that use the same model ID.

## POST /v1/chat/completions

OpenAI-style Chat Completions. Supports text messages, assistant tool-call history, tool results, tool schemas, temperature, max token limits, stop sequences, and streaming.

~~~json
{
  "model": "provider/model-id",
  "messages": [
    { "role": "user", "content": "Summarize this project." }
  ],
  "stream": false,
  "temperature": 0.7,
  "max_tokens": 512
}
~~~

For tool use, provide standard tools: [{type:"function", function:{name,description,parameters}}]. The model's tool calls are returned to the client; the Gateway does not execute tools.

Streaming uses SSE data frames and ends with the literal data: [DONE] marker. Usage chunks are sent when stream_options.include_usage is true.

Not supported yet: image content, response_format, non-default top_p, forced/named tool_choice, and complete parity with every OpenAI extension. Reasoning may be surfaced in the non-standard reasoning_content extension field.

## POST /v1/messages

Anthropic-style Messages. Supports text, system text, tool-use history, tool-result messages, tool schemas, temperature, max tokens, stop sequences, and streaming.

~~~json
{
  "model": "provider/model-id",
  "max_tokens": 512,
  "system": "You are a concise assistant.",
  "messages": [
    { "role": "user", "content": "Explain this gateway." }
  ],
  "stream": false
}
~~~

Streaming uses Anthropic event names including message_start, content_block_start, content_block_delta, content_block_stop, message_delta and message_stop. Text, thinking and tool-use blocks are mapped from DSH event indexes.

Not supported yet: image/file blocks, explicit thinking budget controls, non-auto tool_choice, prompt caching semantics and complete client-specific header parity. Non-stream usage is included only when DSH emits it. Anthropic's streaming message_start requires an initial usage object, so it begins with zero counts; the final message_delta carries the actual DSH counts when available.

## Errors

- 400: malformed or unsupported request parameters/content.
- 401: missing or invalid Gateway API Key.
- 502: upstream DSH Runtime / Adapter generation failure.
- 500: internal Gateway failure.

Error response shape:

~~~json
{
  "error": {
    "message": "Human-readable error",
    "type": "server_error",
    "code": "dsh_runtime_error"
  }
}
~~~

## Cancellation and streaming

Client disconnects are propagated through AbortSignal to the Adapter and then to ctx.llm.stream. Actual provider cancellation depends on that provider's DSH adapter honoring the signal; verify it on the target DSH release.

---

# 中转站 / 门户 API（v2.0）

以下端点均挂在 `API_PREFIX` 下（默认 `/ai`，例如 `http://127.0.0.1:8000/ai`）。除注册、登录、公开模型目录、健康检查外，均需要鉴权：

~~~http
Authorization: Bearer <access_token 或 sk_proxy_ API Key>
~~~

- **会话令牌**：`POST /auth/login` 返回的 `access_token`，格式 `xkb_sess_*`，有效期 7 天；用于门户与插件面板，修改密码后旧令牌立即失效。
- **API Key**：`sk_proxy_*`，创建时明文只返回一次，服务端仅保存哈希；用于所有 OpenAI / Anthropic 客户端，也可访问账户只读接口。
- **管理员**：管理端点使用独立的 `X-Admin-Key` 请求头（对应 `ADMIN_KEY`）。

## 账号

### POST /auth/register

~~~json
{
  "username": "xiaokai",
  "email": "xiaokai@example.com",
  "password": "your-password",
  "accept_terms": true,
  "ref": "XK1-5D6681"
}
~~~

`ref` 为可选的邀请码。返回 `access_token`、`api_key`（首次创建，明文只出现一次）、`prefix`、`balance`、`user_id` 等字段；邀请人与被邀请人各得 `invite_bonus` 奖励（默认 0.5 元，0 表示关闭）。关闭注册时返回 403。

### POST /auth/login

~~~json
{ "username": "xiaokai", "password": "your-password" }
~~~

返回 `access_token`（7 天会话令牌）。**不会轮换已有 API Key**；仅当账号没有可用 Key 时自动创建一把并返回 `api_key`（同时带 `key_created: true`）。

### 其他账号端点

| 端点 | 方法 | 说明 |
| --- | --- | --- |
| `/auth/logout` | POST | 退出登录（会话令牌为无状态签名令牌，由客户端同时清理本地令牌） |
| `/auth/me` | GET | 当前用户信息（用户名、邮箱、余额、角色、注册时间等） |
| `/auth/profile` | PATCH | 修改邮箱（`{ "email": "..." }`） |
| `/auth/change-password` | POST | `{ "old_password": "...", "new_password": "..." }`；成功后旧会话令牌失效，API Key 不受影响，并在响应中返回当前设备的新 `access_token` |
| `/auth/balance` | GET | 余额、价格、`checkin_streak`、`checkin_month_count`、`checkin_dates`、`invite_bonus` 等 |
| `/auth/signin` | POST | 每日签到，返回获得额度与最新余额 |
| `/auth/redeem` | POST | `{ "code": "XK-XXXXXXXX" }` 兑换码充值 |
| `/auth/transactions` | GET | 额度流水（`limit` 1–200，默认 50，按时间倒序） |
| `/auth/referral` | GET | `code`、`bonus_each`、`invited_count`、`total_bonus`、`recent` |

## API Key

| 端点 | 方法 | 说明 |
| --- | --- | --- |
| `/auth/keys` | GET | 当前用户的 Key 列表（`id`、`name`、`prefix`、`is_active`、`quota`、`expires_at`、`allowed_models` 等） |
| `/auth/keys` | POST | 创建 Key：`{ "name": "论文写作", "quota": 10, "expires_in_days": 30, "allowed_models": "xkb-gpt-5,xkb-claude-*" }`；返回一次性明文 `api_key` |
| `/auth/keys/{id}` | PATCH | 修改名称、启用状态、额度、有效期、允许模型白名单 |
| `/auth/keys/{id}` | DELETE | 删除 Key |
| `/auth/keys/{id}/rotate` | POST | 轮换密钥：旧密钥立即失效，返回新的明文 `api_key`，名称 / 额度 / 有效期 / 白名单保持不变 |

模型白名单使用逗号分隔，支持 `*` 通配（如 `xkb-*`）；留空表示允许所有模型。停用、过期或已删除 Key 调用时返回 401；模型不在白名单返回 403；余额或 Key 额度不足返回 402。

## 用量

| 端点 | 方法 | 说明 |
| --- | --- | --- |
| `/auth/usage` | GET | 明细列表，支持 `days`、`model`、`key_id`、`endpoint`、`limit`、`offset` 等筛选 |
| `/auth/usage/summary` | GET | 汇总：`total_requests`、`total_tokens`、`prompt_tokens`、`completion_tokens`、`total_cost`、`avg_latency_ms`、`success_rate`、`active_days`、`peak_day`、`daily`、`by_model`、`by_key`、`by_endpoint`、`by_upstream` 等 |
| `/auth/usage/export` | GET | 导出当前筛选条件或所选天数的 CSV（UTF-8 带 BOM，可直接用 Excel 打开） |

## 对话与模型

`POST /v1/chat/completions`（OpenAI）与 `POST /v1/messages`（Anthropic）既接受 API Key，也接受会话令牌（门户在线对话使用）；会话令牌调用时会选用该账号最早创建且可用的 API Key 做额度与白名单校验。响应头携带 `X-Request-Id`、`X-Upstream`、`X-Upstream-Model`、`X-Cost`、`X-Balance-Remaining`。

| 端点 | 方法 | 说明 |
| --- | --- | --- |
| `/v1/catalog` | GET | 模型目录：`id`、`name`、`provider`、`provider_label`、`tags`、`price_in`、`price_out`、`capabilities`、`is_alias`、`status` |
| `/v1/models` | GET | OpenAI 兼容模型列表（已鉴权时随 Key 白名单过滤） |
| `/v1/aliases/health` | GET | 别名健康状态 |
| `/v1/aliases/probe` | POST | 主动探测别名上游可达性 |
| `/pricing` | GET | 公开价格表 |
| `/upstreams` | GET | 上游线路列表与探测结果（已鉴权） |
| `/health` | GET | 服务状态、版本、运行设置（`invite_bonus`、`registration_enabled` 等）与能力清单 |

## 管理后台（X-Admin-Key）

| 端点 | 方法 | 说明 |
| --- | --- | --- |
| `/admin/stats` | GET | 指标统计：累计 / 今日 / 近 7 日新增、14 天趋势、今日热门模型 |
| `/admin/users` | GET | 用户搜索与分页（`q`、`limit`、`offset`） |
| `/admin/users/{id}/balance` | POST | 调账：`{ "delta": 5, "note": "活动奖励" }`（负数不会扣成负数） |
| `/admin/users/{id}/status` | POST | 启用 / 停用账号：`{ "is_active": false }` |
| `/admin/redeem-codes` | GET / POST | 列表 / 生成单个兑换码：`{ "amount": 5, "max_uses": 1, "expires_in_days": 30, "note": "..." }`（可传 `code` 自定义，否则随机 `XK-XXXXXXXX`） |
| `/admin/redeem-codes/batch` | POST | 批量生成 1–100 个：`{ "count": 10, "amount": 5, "max_uses": 1, "prefix": "XK", "expires_in_days": 30, "note": "..." }` |
| `/admin/redeem-codes/{id}` | DELETE | 删除兑换码 |
| `/admin/settings` | GET / PUT | 系统设置：站名、公告、条款、价格、最低扣费、`daily_checkin_amount`、`new_user_bonus`、`invite_bonus`、`registration_enabled` 等 |
| `/admin/usage` | GET | 最近调用日志（`limit`） |

## 错误格式

~~~json
{ "detail": "余额不足，请签到、兑换或联系管理员充值" }
~~~

| HTTP 状态码 | 含义 |
| --- | --- |
| 400 | 参数错误、兑换码无效 / 已用完、邀请码无效等 |
| 401 | 未登录、令牌过期、Key 无效 / 停用 / 过期 |
| 402 | 账户余额不足或 Key 额度不足 |
| 403 | 模型不在 Key 白名单、账号被停用或管理员密钥错误 |
| 404 | 资源不存在或管理端点已关闭（未配置 `ADMIN_KEY`） |
| 429 | 触发速率限制或并发保护 |
