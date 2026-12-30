# DSH 小K 模型中转站 · dsh-xiaokai-token-bank

![DSH 小K 模型中转站横幅](docs/assets/banner.png)

> **一个仓库，两种形态**：① **DSH 插件**——把 DSH 已配置的模型共享为本机 / 局域网 / 公网可用的 OpenAI + Anthropic API；② **独立中转站**——FastAPI 后端 + 全新门户站点，聚合 NVIDIA、AMD Radeon、本机 DSH 线路，支持多用户、Key 级额度、签到、兑换码、管理后台与按 Token 计费。（v1.0.1）

[![license](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![dsh](https://img.shields.io/badge/DSH-0.2.x%20--%200.4.x-6E56CF.svg)](https://github.com/deepseek-ai)
[![node](https://img.shields.io/badge/Node-%E2%89%A520-339933.svg)](package.json)
[![OpenAI Compatible](https://img.shields.io/badge/OpenAI-compatible-10A37F.svg)](#接口一览)
[![Anthropic Compatible](https://img.shields.io/badge/Anthropic-compatible-D97757.svg)](#接口一览)

## v1.0.1 复查修复（2026-12-30）

- 修复 `CORS_ORIGINS=*` 与 `allow_credentials=True` 的浏览器规范冲突：通配来源时自动关闭凭证模式，仅在显式列出来源时允许 Cookie / Authorization 凭证。
- 补全 `server/.env.example`：加入 AMD Token Factory、`ADMIN_KEY`、限流 / 并发、模型探测与失败切换等全部生产配置项。
- 再次完成桌面端 / 移动端站点视觉复验（顶栏徽标宽度、桌面汉堡按钮隐藏、移动端抽屉菜单）与旧 `/panel` 登录页检查。

## v1.0.0 新增

- **新版中转站门户**（`server/site/`）：总览、模型广场、在线对话（流式/Markdown）、API Key、用量统计（图表 + CSV）、额度中心、接入文档（8 个客户端预设）、服务状态、管理后台；深浅主题、移动端适配、支持 `embed.html?embed=1` 嵌入。
- **Anthropic 兼容**：`/v1/messages`（含流式与 tool_use）与 `/v1/messages/count_tokens`，Claude Code 可直接接入。
- **运营能力**：Key 额度上限 / 有效期 / 模型白名单、兑换码、交易流水、动态调价与公告、管理员用户管理。
- **安全加固**：插件管理端点仅本机回环可访问；中转地址可通过 `DSH_RELAY_URL` 等环境变量配置；CI 不再容忍失败步骤。

## 亮点

- **DSH 模型一键变 API**：装好 DSH 插件后，DSH 里已配置的模型（TokenBank / NVIDIA / 灵犀·Tabbit / XD Pool / 免费模型 等）直接通过 OpenAI `/v1/chat/completions`、`/v1/models` 与 Anthropic `/v1/messages` 对外提供服务。
- **装完即用**：首次启动自动生成 `.env` 与强随机密钥，默认监听 `http://127.0.0.1:8787`，无需折腾配置文件。
- **全链路用量统计**：本机 / 局域网 / 公网三种访问来源的 Token 用量，按来源、按模型、按调用者统计；设置面板里查看状态、地址、Key、模型数、用量，并一键复制配置或改 Key。
- **思考强度映射**：支持 OpenAI `reasoning_effort` 与 Anthropic `thinking.budget_tokens`，在协议之间正确转换。
- **完整中转站**：注册登录、每日签到领额度、多 API Key（明文只显示一次、库存哈希）、按 token 计费、余额不足 HTTP 402、品牌别名 `xkb-*`、多上游自动切换。
- **站点板块可就地嵌入**：小K的小匣子主站独立「AI 中转站」板块，含模型列表、API Key、用量、在线对话测试与接入文档。

## 它适合谁

| 你是 | 可以拿它做什么 |
| --- | --- |
| DSH 用户 | 把 DSH 里已经接好的模型共享给脚本、编辑器、聊天客户端或其他程序 |
| 开发者 | 用统一地址与 Key 调多家模型，避开各厂商 SDK 差异 |
| 小团队 / 站长 | 自托管中转站，给成员发 Key、看用量、按 token 计费 |
| 网站访客 | 在小K的小匣子 `#/llmproxy` 登录后直接拿 Key、测试模型、查看用量 |

## 两种形态

### 1）DSH 插件：本机模型网关

安装：

```bash
dsh plugin add github:schvinkk/dsh-xiaokai-token-bank
```

装好后重启 DSH，插件会自动生成 `.env` 并启动网关（默认 `http://127.0.0.1:8787`）。

- 把 DSH 已配置模型暴露为 OpenAI 兼容 `/v1/chat/completions`、`/v1/models` 和 Anthropic 兼容 `/v1/messages`
- 支持流式响应（SSE）
- 本机 / 局域网 / 公网 Token 用量统计（按来源、按模型、按调用者）
- 设置面板：状态、地址、API Key、模型数、用量、复制配置、改 Key
- 首次启动自动生成 `.env` 与强随机密钥
- 适配 DSH `0.2.x`–`0.4.x`，Node `>= 20`

### 2）中转站：多用户 API 平台

- 用户注册 / 登录 / 每日签到领额度
- 多 API Key 管理：新建 / 删除 / 轮换，明文只显示一次，库存哈希
- 按 token 计费：`DEFAULT_PRICE_IN` / `DEFAULT_PRICE_OUT`，单次最低 `MIN_CHARGE`
- 余额不足拒绝（HTTP 402）
- 用量记录：模型、token、花费、时间
- 品牌模型别名 `xkb-*`：对外不暴露上游原名（约 27 个别名）
- 多上游路由：NVIDIA / DeepSeek / 智谱 / 千问 / 本机 DSH 网关，失败自动切换
- 网站板块：模型列表、API Key、用量、对话测试、接入文档；后端走 Supabase Edge Function（`ai-auth` / `llm-proxy`）

## 架构总览

![DSH 小K 模型中转站架构总览](docs/assets/architecture.png)

<sub>架构示意图（依据本仓库 `packages/`、`server/`、`edge/`、`site/` 目录绘制）。</sub>

## 仓库结构

```
packages/            DSH 插件（pnpm Monorepo）
  dsh-plugin/        插件入口（自动生成 .env、启动网关）
  gateway-core/      OpenAI / Anthropic 兼容 API、鉴权、用量统计
  dsh-adapter/       与 DSH Runtime 通信（ctx.llm）
  shared/            共享类型
server/              中转站后端（FastAPI：注册 / 登录 / API Key / 余额 / 计费 / 用量）
  app/               后端代码
  site/              可嵌入的站点板块
  ai-proxy-panel.html 控制台面板
client.js            插件侧设置面板
edge/                Supabase Edge Functions（ai-auth / llm-proxy）
site/                门户前端（llmproxy.js）
docs/                接入文档、架构、配置、故障排查
scripts/             局域网防火墙、同步等脚本
icon.svg             插件图标
```

文档导航：[API 参考](docs/api-reference.md) · [架构](docs/architecture.md) · [配置](docs/configuration.md) · [DSH 运行时验证](docs/dsh-runtime-validation.md) · [插件市场](docs/plugin-market.md) · [故障排查](docs/troubleshooting.md)

## 快速开始

### 插件（DSH 用户，推荐）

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

### 公网访问

使用 Cloudflare Tunnel 把本机 `8787` 暴露为固定 HTTPS 域名（免费），配合网站板块的 Key 鉴权与计费；或直接把 `server/` 部署到自己的服务器。公网暴露前请务必使用强随机 API Key，并开启 HTTPS。

## 配置（插件 `.env`）

| 变量 | 说明 | 默认 |
| --- | --- | --- |
| `GATEWAY_HOST` | 监听地址 | `127.0.0.1` |
| `GATEWAY_PORT` | 端口 | `8787` |
| `GATEWAY_API_KEYS` | API Key（逗号分隔，≥24 位） | 首次自动生成 |
| `GATEWAY_ALLOW_LAN` | 允许局域网绑定 | `true`（首次生成） |
| `DSH_ADAPTER_URL` | Adapter 地址 | `http://127.0.0.1:8788` |
| `DSH_ADAPTER_TOKEN` | Adapter 密钥（≥24 位，与 API Key 不同） | 首次自动生成 |
| `HIDDEN_MODELS` | 隐藏的模型（逗号分隔） | 空 |

中转站计费相关环境变量：`DEFAULT_PRICE_IN`（输入单价）、`DEFAULT_PRICE_OUT`（输出单价）、`MIN_CHARGE`（单次最低扣费）。

## 接口一览

| 接口 | 方法 | 说明 |
| --- | --- | --- |
| `/v1/models` | GET | 当前可用模型列表（插件形态来自 DSH；中转站形态使用 `xkb-*` 别名） |
| `/v1/chat/completions` | POST | OpenAI 兼容对话，支持 `stream` 与 `reasoning_effort` |
| `/v1/messages` | POST | Anthropic 兼容对话，支持 `thinking.budget_tokens` |

调用示例见 [API 参考](docs/api-reference.md)。

## 计费与用量

- 用量按输入 / 输出 token 分别计价（`DEFAULT_PRICE_IN` / `DEFAULT_PRICE_OUT`），单次最低按 `MIN_CHARGE` 结算。
- 余额不足时返回 HTTP `402`，不会透传上游。
- 插件形态同样会记录本机 / 局域网 / 公网来源的 Token 用量，面板内按来源、模型、调用者查看。
- 中转站与自托管后端的数据库结构、接口及 Edge 函数和私有仓库 `schvinkk/xiaokai-token-bank` 保持同源同步。

## 安全与边界

- API Key 明文只在生成时显示一次，服务端仅保存哈希。
- 插件 `.env` 不进版本库；上游凭据只保存在服务端环境变量或安全存储中。
- 首次启动自动生成强随机密钥；公网访问请务必启用 HTTPS 与强 Key。
- 模型别名 `xkb-*` 只用于对外品牌露出，不改变实际转发目标。
- 本项目只做协议转换与计费转发，不代理任何账号凭据，不绕过上游服务条款。

## 验证情况

- 适配 DSH `0.2.x`–`0.4.x`，Node `>= 20`。
- 插件安装后模型列表、对话（流式 / 非流式）、用量统计、设置面板与自动 `.env` 生成均通过本地验证。
- 站点板块已上线于小K的小匣子 `#/llmproxy`。

## 许可

MIT，见 [LICENSE](LICENSE)。