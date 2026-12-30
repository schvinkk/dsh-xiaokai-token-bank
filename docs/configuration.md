# Configuration Reference

The DSH plugin reads environment variables from the DSH process. It also attempts to load a .env file from the process working directory. Never commit real secrets.

## Required secrets

| Variable | Required | Description |
| --- | --- | --- |
| GATEWAY_API_KEYS | Yes | Comma-separated API keys accepted by public Gateway routes. Each key must be at least 24 characters. |
| DSH_ADAPTER_TOKEN | Yes | Separate token for Gateway-to-Adapter authentication. Minimum 24 characters. |

Generate two different values with openssl rand -hex 32. Never reuse a provider credential.

## Gateway

| Variable | Default | Description |
| --- | --- | --- |
| GATEWAY_HOST | 127.0.0.1 | Public API bind address. Keep loopback for local use. |
| GATEWAY_PORT | 8787 | Public API port, 1–65535. |
| HIDDEN_MODELS | empty | Comma-separated exact model IDs hidden from /v1/models. |
| LOG_LEVEL | info | Fastify logger level. |

## Adapter Bridge

| Variable | Default | Description |
| --- | --- | --- |
| DSH_ADAPTER_HOST | 127.0.0.1 | Internal bridge bind address. Do not expose directly. |
| DSH_ADAPTER_PORT | 8788 | Internal bridge port, 1–65535. |
| DSH_ADAPTER_URL | http://127.0.0.1:8788 | Gateway's internal bridge URL. Change only when the topology requires it. |
| DSH_MANUAL_MODELS | empty | JSON array for models not returned by DSH catalog discovery. |

Manual model example:

~~~json
[
  { "provider": "my-provider", "id": "my-model", "displayName": "My Model" }
]
~~~

The exposed ID becomes my-provider/my-model. Manual declarations only add catalog entries; they do not create providers or make an unavailable model callable.

## Example environment

~~~dotenv
GATEWAY_HOST=127.0.0.1
GATEWAY_PORT=8787
GATEWAY_API_KEYS=replace-with-a-random-secret-of-at-least-24-characters
DSH_ADAPTER_URL=http://127.0.0.1:8788
DSH_ADAPTER_TOKEN=replace-with-a-different-random-secret
DSH_ADAPTER_HOST=127.0.0.1
DSH_ADAPTER_PORT=8788
HIDDEN_MODELS=
LOG_LEVEL=info
~~~

## Network exposure

Both services are restricted to loopback in this Alpha release. Non-loopback Gateway hosts and remote Adapter URLs are rejected. For remote clients, use a separately secured private tunnel or reverse proxy in front of the local Gateway; do not change the Adapter Bridge bind address. A first-party LAN/TLS mode is not implemented yet.

---

## 中转站后端（`server/.env`）

`server/` 是独立 FastAPI 服务，配置读取自环境变量或 `server/.env`，完整样例见 `server/.env.example`。

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./data.db` | PostgreSQL（`postgresql+psycopg://...`）或 SQLite |
| `API_PREFIX` | `/ai` | 所有后端接口前缀；门户与接入文档自动识别 |
| `ADMIN_KEY` | 空 | 管理后台密钥（`X-Admin-Key`）；留空时管理端点整体隐藏 |
| `CORS_ORIGINS` | `*` | 允许的跨域来源，逗号分隔；为 `*` 时自动关闭凭证模式 |
| `NVIDIA_API_KEY` / `AMD_API_KEY` | 空 | 上游线路密钥 |
| `DSH_BASE_URL` / `DSH_API_KEY` | 空 | 本机 DSH 网关上游（可选） |
| `DEFAULT_PRICE_IN` / `DEFAULT_PRICE_OUT` | `0.002` / `0.008` | 输入 / 输出每千 Token 单价默认值（元） |
| `MIN_CHARGE` | `0.001` | 单次最低扣费默认值（元） |
| `DAILY_CHECKIN_AMOUNT` | `1.0` | 每日签到额度默认值（元） |
| `NEW_USER_BONUS` | `0.0` | 新用户注册赠送默认值（元） |
| `INVITE_BONUS` | `0.5` | 邀请人与被邀请人各得的奖励默认值（元，0 = 关闭） |
| `RATE_LIMIT_PER_MIN` | `30` | 每用户每分钟请求上限（0 = 不限） |
| `MAX_CONCURRENT_PER_USER` | `3` | 每用户并发请求上限（0 = 不限） |
| `AUTO_SYNC_MODELS` | `true` | 启动时联网同步上游模型；离线部署设为 `false` |
| `PROBE_ALIASES_ON_STARTUP` | `true` | 启动时探测别名；离线部署设为 `false` |
| `UPSTREAM_FAILOVER` / `MAX_UPSTREAM_ATTEMPTS` | `true` / `3` | 上游失败时自动切换与最多尝试次数 |

> 价格、签到、赠送、邀请奖励、站名、公告、条款与注册开关的环境变量作为默认值；在管理后台「系统设置」保存后会写入 `llm_settings`，此后以数据库设置为准，再改环境变量不会覆盖已保存的后台设置。
