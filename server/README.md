# 小 K 模型中转站 · FastAPI 后端（v2.0.0 · Signal Desk）

多上游大模型 API 中转：统一 OpenAI / Anthropic 接口，按 Token 计费，支持多用户、7 天会话令牌、Key 级额度与轮换、邀请好友、连续签到、兑换码、用量分析与管理员后台，并内置 **Signal Desk 2.0** 门户（桌面 / 移动 / iframe 嵌入）。

## 快速开始

```bash
cd server
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # 填 DATABASE_URL、ADMIN_KEY、NVIDIA_API_KEY、AMD_API_KEY
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

打开 `http://127.0.0.1:8000/` 即为新版门户（手机 / 桌面自适应，支持 `?embed=1` 嵌入）。`/panel` 保留旧单文件控制台。

## 主要环境变量

| 变量 | 说明 |
| --- | --- |
| `DATABASE_URL` | PostgreSQL（`postgresql+psycopg://...`）或 SQLite（`sqlite:///./data.db`） |
| `API_PREFIX` | 接口前缀，默认 `/ai`（站点与文档自动适配） |
| `ADMIN_KEY` | 管理后台密钥（对应请求头 `X-Admin-Key`）；留空则关闭管理端点 |
| `NVIDIA_API_KEY` / `AMD_API_KEY` | 上游密钥；AMD 使用静态白名单模型 |
| `DSH_BASE_URL` / `DSH_API_KEY` | 本机 DSH 网关（可选） |
| `AUTO_SYNC_MODELS` / `PROBE_ALIASES_ON_STARTUP` | 启动时联网同步 / 探测，离线部署设为 `false` |
| `NEW_USER_BONUS` | 新用户赠送额度默认值（后台保存后以数据库设置为准） |
| `INVITE_BONUS` | 邀请奖励默认值：双方各得多少元（后台保存后以数据库设置为准） |
| `DAILY_CHECKIN_AMOUNT` | 每日签到额度默认值 |
| `DEFAULT_PRICE_IN` / `DEFAULT_PRICE_OUT` / `MIN_CHARGE` | 计价默认值 |

## 门户 2.0（`server/site/`）

- **账号**：注册（支持邀请码）/ 登录 / 退出、7 天会话令牌、改邮箱、改密码。
- **总览**：余额、签到、近 30 天用量、精选模型、快速入口。
- **模型广场**：搜索、线路筛选、能力标签、收藏、详情弹窗与「用此模型对话」。
- **在线对话**：多会话（保存在浏览器，按用户隔离）、SSE 流式、思考过程、Markdown 表格 / 代码块复制、重新生成、温度 / 思考强度 / 系统提示词。
- **API Key**：创建模板、额度、有效期、模型白名单、轮换密钥、启停、删除。
- **用量统计**：7 / 30 / 90 天；花费 / Token / 请求柱状图；按模型 / Key / 接口 / 上游拆分；CSV 导出。
- **额度中心**：签到日历与连续天数、邀请码 / 链接复制与记录、兑换码、流水筛选。
- **接入文档**：多语言代码示例 + 12 个常用客户端预设，一键复制。
- **服务状态**：服务 / 上游探测与管理员入口。
- **管理后台**：数据概览（14 天双图 + 热门模型）、用户搜索 / 调账 / 启停、兑换码单个与批量生成、系统设置（含注册开关）、调用日志。

## 功能与端点

- **对话**：`POST /v1/chat/completions`（OpenAI，流式 / 非流式）、`POST /v1/messages` 与 `/v1/messages/count_tokens`（Anthropic 兼容）。均支持 API Key 或会话令牌。
- **模型**：`GET /v1/models`、`GET /v1/catalog`、`GET /v1/aliases/health`、`GET /v1/aliases/probe`、`GET /pricing`、`GET /upstreams`、`GET /health`。
- **账号**：`POST /auth/register`、`POST /auth/login`、`POST /auth/logout`、`GET /auth/me`、`PATCH /auth/profile`、`POST /auth/change-password`、`GET /auth/balance`、`POST /auth/signin`、`POST /auth/redeem`、`GET /auth/transactions`、`GET /auth/referral`。
- **Key**：`GET/POST /auth/keys`、`PATCH/DELETE /auth/keys/{id}`（名称、启用、额度、有效期、允许模型）、`POST /auth/keys/{id}/rotate`（重置密钥，保留元数据）。
- **用量**：`GET /auth/usage`（分页 / 模型 / 天数 / Key 筛选）、`GET /auth/usage/summary`（输入输出 Token、延迟、成功率、活跃天数、按 Key / 接口拆分等）、`GET /auth/usage/export`（CSV，带 BOM）。
- **管理**：`GET /admin/stats`、`/admin/users`、`POST /admin/users/{id}/balance`、`/status`、`/admin/redeem-codes`、`POST /admin/redeem-codes/batch`（1–100 个）、`/admin/settings`（含 `invite_bonus`、`registration_enabled`）、`/admin/usage`。

计费默认输入 ¥0.002 / 输出 ¥0.008 每千 Token，单次最低 ¥0.001；价格、签到额度、新人赠送、邀请奖励、站名、公告、条款与注册开关均可在管理后台动态调整。余额与 Key 额度在扣费时用条件更新原子校验，并发请求不会超扣；余额或额度不足返回 402，停用 / 过期 Key 返回 401，模型不在白名单返回 403。

## 数据库迁移

- 使用 PostgreSQL 时，请按 `app/supabase_migration.sql` 初始化或升级；v2.0 新增 `llm_referrals` 表。
- 使用 SQLite 时会在启动时自动建表；旧库升级时会自动补建缺失的 `llm_referrals` 表与增量列。

## 测试

```bash
cd server
DATABASE_URL=sqlite:////tmp/xkb_pytest.db NVIDIA_API_KEY=test-key AMD_API_KEY=test-amd \
  ADMIN_KEY=adm-test AUTO_SYNC_MODELS=false PROBE_ALIASES_ON_STARTUP=false \
  python3 -m pytest tests -q
```

当前 14 项测试全部通过（详见仓库根目录 [CHANGELOG](../CHANGELOG.md)）。
