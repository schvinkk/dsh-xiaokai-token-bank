# AI 中转站（token bank）

多上游大模型中转服务，对外只暴露自有品牌模型名（`xkb-*`），后端统一计费、限额度、记录用量。存储使用 Supabase Postgres，与主站 `schvinkk/xiaokai-useful-box` 共用同一个 Supabase 项目。

## 特性

- 多上游路由：NVIDIA / DeepSeek / 智谱 / 千问 / 本机 DSH 网关，可通过 `EXTRA_UPSTREAMS` 追加
- 品牌模型别名：36 个 `xkb-*` 名映射到各家当前旗舰/主力型号，前台不暴露第三方原始名
- 账号体系：注册、登录、API Key 轮换、Key 列表与删除；停用账号后登录与推理全部拒绝
- 额度：每日签到赠送 1 元，余额 ≤ 0 直接拒绝（HTTP 402），按 token 计费
- 扣费原子化：单条 `UPDATE ... WHERE balance >= cost` 条件更新，多实例/并发下不会超扣成负数
- 限流：每 Key 每分钟请求数 + 每用户并发数（流式响应在生成器结束才释放并发名额）
- 用量记录：每次调用落库（品牌别名、上游模型、所属上游、token 数、花费、客户端 IP、时间）
- 流式计费兜底：上游不回 usage 时按内容长度估算，避免漏计费；上游失败预扣退回
- 管理接口：`/ai/admin/*`（统计、用户、调余额、停用、全局用量），`ADMIN_KEY` 为空时整体隐藏
- 静态站点板块：`/site/`（含可嵌入的 `embed.html`）
- 单文件面板：`/`（完整控制台）与 `ai-proxy-panel.html`（可嵌入主站）

## 快速开始

```bash
python -m venv .venv
./.venv/bin/pip install -r requirements.txt
cp .env.example .env    # 填 DATABASE_URL 与各上游 API Key
./.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

打开 `http://<host>:8000/` 即是控制台。

## 配置

| 变量 | 说明 | 默认值 |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./proxy.db` 或 `postgresql+psycopg://user:pass@host:5432/postgres?sslmode=require` | `sqlite:///./proxy.db` |
| `API_PREFIX` | 所有 API 的路径前缀 | `/ai` |
| `CORS_ORIGINS` | 允许的来源，`*` 或逗号分隔 | `*` |
| `NVIDIA_API_KEY` | NVIDIA 开放平台 Key | 空 |
| `AMD_API_KEY` | AMD Radeon Cloud Token Factory Key（`rc-` 开头） | 空 |
| `AMD_MODELS` | AMD 上游白名单模型（实测可用 11 个） | 见 config.py |
| `FILTER_SYNCED_TO_ALIASES` | 只展示别名引用 + dsh + 白名单上游；false = 全量 | `true` |
| `MODEL_ALLOWLIST` | 额外筛选名单（逗号分隔，`*` 通配） | 空 |
| `DSH_BASE_URL` / `DSH_API_KEY` | 本机 dsh-model-gateway 网关 | `http://127.0.0.1:8787/v1` |
| `DEEPSEEK_API_KEY` / `ZHIPU_API_KEY` / `QWEN_API_KEY` | 官方 Key | 空 |
| `EXTRA_UPSTREAMS` | JSON 数组，追加自定义上游 | 空 |
| `MODEL_MAP_JSON` | JSON 对象，覆盖内置别名 | 空 |
| `DAILY_CHECKIN_AMOUNT` | 每日签到赠送额度（元） | `1.0` |
| `DEFAULT_PRICE_IN` / `DEFAULT_PRICE_OUT` | 元 / 1K tokens | `0.002` / `0.008` |
| `MIN_CHARGE` | 单次最低扣费 | `0.001` |
| `RATE_LIMIT_PER_MIN` | 每 Key 每分钟请求数，0=不限 | `30` |
| `MAX_CONCURRENT_PER_USER` | 单用户并发上限，0=不限 | `3` |
| `UPSTREAM_TIMEOUT_SECONDS` | 转发到上游的总超时（秒） | `180` |
| `ADMIN_KEY` | 管理接口密钥，空=隐藏 `/ai/admin/*` | 空 |

## Supabase 存储

表结构（与主站同项目、同库不同表前缀）：

| 表 | 用途 |
|---|---|
| `llm_users` | 账号、密码哈希、余额 |
| `llm_api_keys` | API Key 哈希与前缀 |
| `llm_usage_logs` | 调用流水 |
| `llm_signin_logs` | 签到流水 |

建表迁移：

```bash
# 在 Supabase SQL Editor 执行 app/supabase_migration.sql
```

连接方式（推荐用独立角色 + BYPASSRLS，因为表开了 RLS）：

```sql
create role llm_proxy_app login password '你的密码';
grant usage on schema public to llm_proxy_app;
grant select, insert, update, delete on all tables in schema public to llm_proxy_app;
grant usage, select on all sequences in schema public to llm_proxy_app;
alter role llm_proxy_app bypassrls;
```

然后 `.env` 里写：

```env
DATABASE_URL=postgresql+psycopg://llm_proxy_app:你的密码@db.<project-ref>.supabase.co:5432/postgres?sslmode=require
```

SQLite 模式下表结构由 `init_db()` 自动创建；Postgres 模式由迁移管理。

## 接口

前缀 `/ai`。

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/auth/register` | 注册，返回明文 API Key（仅一次） |
| POST | `/auth/login` | 登录，轮换 API Key |
| GET | `/auth/me` | 当前用户 |
| GET | `/auth/balance` | 余额与计费参数 |
| POST | `/auth/signin` | 每日签到 |
| GET/POST | `/auth/keys` | Key 列表 / 新建 |
| DELETE | `/auth/keys/{id}` | 删除 Key |
| GET | `/auth/usage?limit=50` | 最近用量 |
| POST | `/v1/chat/completions` | 对话补全（支持流式） |
| GET | `/v1/models` | 模型列表 |
| GET | `/upstreams` | 上游状态 |
| GET | `/health` | 健康检查 |
| GET | `/admin/stats` | 运营统计（用户数、今日调用/花费/签到、热门模型） |
| GET | `/admin/users` | 用户列表 |
| POST | `/admin/users/{id}/balance` | 调整余额 `{"delta": 5}` |
| POST | `/admin/users/{id}/status` | 停用/启用 `{"is_active": false}` |
| GET | `/admin/usage` | 全局用量流水 |

鉴权：`Authorization: Bearer sk_proxy_xxx` 或 `X-API-Key`；管理接口用 `X-Admin-Key: <ADMIN_KEY>`。

响应头：`X-Balance-Remaining`、`X-Upstream`、`X-Upstream-Model`、`X-Cost`。

## Nginx 反代

```nginx
location /ai/ {
    proxy_pass http://127.0.0.1:8000/ai/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_buffering off;   # 流式响应需要
}
```

## 接入主站

主站仓库 `schvinkk/xiaokai-useful-box` 已有 `ai-proxy-panel.html`。嵌入方式：

```html
<iframe src="https://<中转站域名>/site/embed.html" style="width:100%;height:900px;border:0"></iframe>
```

或直接用主站里的面板文件：

```html
<script>window.PROXY_BASE="https://<中转站域名>";</script>
<iframe src="ai-proxy-panel.html" style="width:100%;height:900px;border:0"></iframe>
```

面板优先显示 `xkb-*` 品牌模型；若上游别名探测全部失败，则回退显示上游真实模型名。

## 后端实现说明

仓库内有两套后端，接口形状兼容，部署时只选其一：

- `app/`（FastAPI，本文档默认）：密码用 bcrypt 存储，签到判重按 `created_at`，扣费走 SQLAlchemy 原子 `UPDATE`。
- `edge/llm-proxy/index.ts`（Supabase Edge Function）：密码用 PBKDF2-SHA256（WebCrypto，格式 `pbkdf2$迭代$盐$哈希`）存入 `password_hash`，签到判重按 `created_at`（UTC 自然日），扣费/加款走 Postgres RPC `llm_deduct_balance` / `llm_add_balance`（原子，见迁移脚本）。

两者都要求 `email`、都用 `password_hash` 存密码哈希、都按 `created_at` 判签到，可共用同一套表。Edge Function 部署前需配置 Secrets：

```bash
supabase secrets set DSH_UPSTREAM_KEY=<上游网关 Key>   # 必填，不再硬编码在源码
# 可选：DSH_UPSTREAM_URL / PRICE_PER_REQUEST / CHECKIN_AMOUNT
```

并先执行 `app/supabase_migration.sql`（含 `llm_usage_logs` 的 `alias`/`upstream` 列与两个余额 RPC）。

## 部署

```bash
docker build -t llm-proxy .
docker run -d --name llm-proxy --env-file .env -p 8000:8000 llm-proxy
```
