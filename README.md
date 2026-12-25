# DSH 小K 模型中转站 · dsh-xiaokai-token-bank

> 合并版：把 **DSH 模型网关**（本机/局域网/公网 API）和 **AI 中转站**（多用户注册、API Key、余额计费、用量统计）合为一个项目。

## 项目结构

```
packages/            DSH 插件（本机网关 + Adapter Bridge + 用量统计 + 设置面板）
  dsh-plugin/        插件入口（自动生成 .env、启动网关）
  gateway-core/      OpenAI / Anthropic 兼容 API、鉴权、用量统计
  dsh-adapter/       与 DSH Runtime 通信（ctx.llm）
  shared/            共享类型
server/              中转站后端（FastAPI：注册/登录/API Key/余额/计费/用量）
  app/               后端代码
  site/              可嵌入的站点板块
  ai-proxy-panel.html 控制台面板
scripts/             局域网防火墙等脚本
```

## 功能

### 1. DSH 模型网关（插件）
- 把 DSH 已配置的模型暴露为 OpenAI 兼容 `/v1/chat/completions`、`/v1/models` 和 Anthropic 兼容 `/v1/messages`
- 首次启动自动生成 `.env` 和强随机密钥，装完即用
- 本机 / 局域网 / 公网三种访问来源的 Token 用量统计（按来源、按模型、按调用者）
- 设置面板（状态、地址、API Key、模型数、用量、复制配置、改 Key）
- 适配 DSH `0.2.x`–`0.4.x`，Node `>= 20`
- 支持 OpenAI `reasoning_effort` 和 Anthropic `thinking.budget_tokens` 思考强度映射

### 2. AI 中转站（server/ + 网站板块）
- 用户注册 / 登录 / 每日签到领额度
- 多 API Key 管理（新建 / 删除 / 轮换，明文只显示一次，库存哈希）
- 按 token 计费（`DEFAULT_PRICE_IN` / `DEFAULT_PRICE_OUT`，单次最低 `MIN_CHARGE`）
- 余额不足拒绝（HTTP 402）
- 用量记录（模型、token、花费、时间）
- 品牌模型别名 `xkb-*`（对外不暴露上游原名）
- 多上游路由（NVIDIA / DeepSeek / 智谱 / 千问 / 本机 DSH 网关），失败自动切换

### 3. 网站板块
- 主站 `xiaokai-useful-box` 的独立「AI 中转站」板块（不在小工具箱里）
- 面板：模型列表、API Key、用量、对话测试、接入文档
- 后端走 Supabase Edge Function（`ai-auth` / `llm-proxy`）

## 快速开始

### 插件（DSH）
```bash
dsh plugin add github:schvinkk/dsh-xiaokai-token-bank
```
装好后重启 DSH，插件会自动生成 `.env` 并启动网关（默认 `http://127.0.0.1:8787`）。

### 中转站后端（可选，自托管）
```bash
cd server
python -m venv venv && ./venv/bin/pip install -r requirements.txt
cp .env.example .env    # 填 DATABASE_URL 与各上游 API Key
./venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## 配置（插件 .env）

| 变量 | 说明 | 默认 |
|---|---|---|
| `GATEWAY_HOST` | 监听地址 | `127.0.0.1` |
| `GATEWAY_PORT` | 端口 | `8787` |
| `GATEWAY_API_KEYS` | API Key（逗号分隔，≥24 位） | 首次自动生成 |
| `GATEWAY_ALLOW_LAN` | 允许局域网绑定 | `true`（首次生成） |
| `DSH_ADAPTER_URL` | Adapter 地址 | `http://127.0.0.1:8788` |
| `DSH_ADAPTER_TOKEN` | Adapter 密钥（≥24 位，与 API Key 不同） | 首次自动生成 |
| `HIDDEN_MODELS` | 隐藏的模型 | 空 |
| `REMOTE_BASE_URL` | 线上中转站地址（含 `/ai`） | `https://xiaokai-useful-box.us.ci/ai` |
| `REMOTE_API_KEY` | 中转站 `sk_proxy_` Key（面板登录后自动写入） | 空 |
| `REMOTE_USERNAME` | 中转站用户名 | 空 |
| `UPSTREAM_MODE` | `auto`=有 Key 走线上否则本机；`local`/`remote` 强制 | `auto` |

### 中转站账号打通

在 DSH 设置面板的「中转站账号」区块可直接**注册 / 登录 / 每日签到 / 退出**，与网站中转站（`xiaokai-useful-box`）共用同一套账号与额度。登录后：

- `/v1/models` 与 `/v1/chat/completions` 自动转发到线上中转站（含流式 SSE、工具调用、用量计费）；
- 退出登录或未配置 Key 时，网关回退到本机 DSH 适配器模型；
- 账号 Key 仅保存在本机 profile 的 `.env`（`REMOTE_API_KEY`），不写入日志或仓库。

> 线上中转站目前提供 OpenAI 兼容接口（`/v1/chat/completions`）；Anthropic `/v1/messages` 仍走本机 DSH 适配器。

## 公网访问

使用 Cloudflare Tunnel 把本机 8787 暴露为固定域名（免费），配合网站板块的 Key 鉴权与计费。详见 `docs/`。

## 许可

MIT
