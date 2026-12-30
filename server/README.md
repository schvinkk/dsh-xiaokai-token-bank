# 小 K 模型中转站 · FastAPI 后端（v1.0.1）

多上游大模型 API 中转：统一 OpenAI / Anthropic 接口，按 Token 计费，支持多用户、Key 级额度、签到、兑换码与管理后台。

## 快速开始

```bash
cd server
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # 填 DATABASE_URL、ADMIN_KEY、NVIDIA_API_KEY、AMD_API_KEY
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

打开 `http://127.0.0.1:8000/` 即为新版门户（手机/桌面自适应）。`/panel` 保留旧单文件控制台，`/site/embed.html?embed=1` 用于网站 iframe 嵌入。

## 主要环境变量

| 变量 | 说明 |
| --- | --- |
| `DATABASE_URL` | PostgreSQL（`postgresql+psycopg://...`）或 SQLite（`sqlite:///./data.db`） |
| `API_PREFIX` | 接口前缀，默认 `/ai`（站点与文档自动适配） |
| `ADMIN_KEY` | 管理后台密钥（对应请求头 `X-Admin-Key`）；留空则关闭管理端点 |
| `NVIDIA_API_KEY` / `AMD_API_KEY` | 上游密钥；AMD 使用静态白名单模型 |
| `DSH_BASE_URL` / `DSH_API_KEY` | 本机 DSH 网关（可选） |
| `AUTO_SYNC_MODELS` / `PROBE_ALIASES_ON_STARTUP` | 启动时联网同步/探测，离线部署设为 `false` |
| `NEW_USER_BONUS` | 首次启动的新用户赠送额度默认值（之后可在后台设置修改） |

## 功能与端点

- **对话**：`POST /v1/chat/completions`（OpenAI，流式/非流式）、`POST /v1/messages` 与 `/v1/messages/count_tokens`（Anthropic 兼容）。
- **模型**：`GET /v1/models`、`GET /v1/catalog`、`GET /v1/aliases/health`、`GET /v1/aliases/probe`、`GET /pricing`、`GET /upstreams`。
- **账号**：`POST /auth/register`、`POST /auth/login`、`GET /auth/me`、`GET /auth/balance`、`POST /auth/signin`、`POST /auth/redeem`、`GET /auth/transactions`。
- **Key**：`GET/POST /auth/keys`、`PATCH/DELETE /auth/keys/{id}`（名称、启用、额度、有效期、允许模型）。
- **用量**：`GET /auth/usage`（分页/模型/天数/Key 筛选）、`GET /auth/usage/summary`。
- **管理**：`GET /admin/stats`、`/admin/users`、`POST /admin/users/{id}/balance`、`/status`、`/admin/redeem-codes`、`/admin/settings`、`/admin/usage`。

计费默认输入 ¥0.002 / 输出 ¥0.008 每千 Token，单次最低 ¥0.001；价格、签到额度、新人赠送、站名、公告与条款均可在管理后台动态调整。余额与 Key 额度在扣费时用条件更新原子校验，并发请求不会超扣；余额或额度不足返回 402，停用/过期 Key 返回 401，模型不在白名单返回 403。

## 测试

```bash
cd server
DATABASE_URL=sqlite:////tmp/xkb_pytest.db NVIDIA_API_KEY=test-key AMD_API_KEY=test-amd \
  ADMIN_KEY=adm-test AUTO_SYNC_MODELS=false PROBE_ALIASES_ON_STARTUP=false \
  python3 -m pytest tests -q
```
