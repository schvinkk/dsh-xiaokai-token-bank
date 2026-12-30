# Changelog

## v1.0.1 (2026-12-30)

### 复查修复
- **CORS 凭证规范**：`CORSMiddleware` 的 `allow_credentials` 改为仅在显式来源列表时开启，避免 `CORS_ORIGINS=*` 与凭证模式冲突导致浏览器跨域失败。
- **配置样例补全**：`server/.env.example` 补齐 AMD 上游、管理员密钥、速率限制 / 并发保护、模型探测与失败切换等配置。
- **最终视觉复验**：确认桌面端顶部徽标尺寸正常、汉堡按钮隐藏，移动端汉堡按钮与抽屉菜单正常，站点无控制台错误。

## v1.0.0 (2026-12-30)

### 新增（中转站）
- **全新门户站点**：重写 `server/site/`（零依赖单页应用），含总览、模型广场、在线对话（流式/Markdown/会话本地保存）、API Key、用量统计（SVG 图表 + CSV 导出）、额度中心（签到/兑换码/流水）、接入文档（8 个客户端预设）、服务状态与管理后台；深浅双主题、桌面/移动自适应、支持 `?embed=1` 嵌入。
- **模型广场 API**：`/v1/catalog` 返回线路、标签、价格、能力、状态；`/v1/models` 同步增强；`/pricing` 公开计价。
- **Anthropic 协议**：新增 `/v1/messages`（非流式 + SSE 事件转换 + tool_use 映射）与 `/v1/messages/count_tokens`，Claude Code / Anthropic SDK 可直接接入。
- **Key 精细化**：每把 Key 支持额度上限（并发下原子防超扣）、有效期、允许模型白名单（`,` 分隔，支持 `*` 通配）与启用/停用、删除。
- **额度与运营**：交易流水、兑换码（管理员生成、次数/有效期/备注）、注册赠送、可配置每日签到与价格、在线公告、系统设置、用户搜索/调账/启停。
- **计费与可观测**：每次请求返回 `X-Request-Id / X-Upstream / X-Upstream-Model / X-Cost / X-Balance-Remaining`；用量记录新增耗时、状态、请求 ID、上游模型；Admin 调用日志。
- **9 项端到端后端测试**（注册/Key/签到/兑换码/管理/OpenAI+Anthropic 非流与流式/限额拦截/静态站点）。

### 安全（插件）
- 修复管理端点信任边界：`/info`、`/info/contribute`、`/info/key` 仅允许本机回环访问，无 Origin 的局域网/公网请求不再被信任；`/info` 不会向远端泄露明文 Key。
- 中转站地址可通过 `DSH_RELAY_URL`、`DSH_RELAY_SITE_URL`、`DSH_CONTRIBUTE_BASE_URL` 与 `GATEWAY_CORS_ORIGINS` 配置；设置面板自动读取 `/info.relayUrl` 与 `relaySiteUrl`。

### 工程
- 新增 Python 3.12 后端测试配置（`/tmp` 改进版 CI 副本待具备 workflow 权限后同步；当前仓库 CI 仍保留原配置）。
- 版本号提升至 `1.0.0`。

## v0.2.1-alpha.6 (merged release)

Merged `schvinkk/dsh-model-gateway` + `schvinkk/xiaokai-token-bank` into one project.

### Added
- `server/` — FastAPI relay backend (register/login/keys/balance/billing/usage).
- Website relay panel with models, API keys, usage, chat test and API docs.
- Unified docs for plugin + relay deployment.

### Plugin
- Auto-generates `.env` with fresh keys on first start (works out of the box).
- Usage tracking (local/lan/public, by model, by caller) + `/info/usage`.
- DSH `0.2.x–0.4.x`, Node `>= 20`.
- Settings panel shows status, addresses, key, models, reasoning levels, usage.

## v0.2.1-alpha.5

- Exempt `/info/usage` from auth so the panel can read usage.

## v0.2.1-alpha.4

- Add token usage tracking and settings-panel usage section.

## v0.2.1-alpha.3

- Auto-generate `.env` on first start; remove startup throw; widen engines.
