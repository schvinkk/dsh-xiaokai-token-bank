# Changelog

## v2.0.2 (2026-12-30) · DSH 一键安装修复

- **修复从 GitHub 安装报 `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`**：移除 `package.json` 的 `prepare` / `prepack` 安装期脚本（构建产物本来就随仓库提交，`lib/` 与 `dist/` 已包含在 `files` 中）。现在 `dsh plugin --profile web add github:schvinkk/dsh-xiaokai-token-bank` 不需要任何 `allowBuilds` 授权或二次重试，装完即可启动。
- **安装命令补全**：README 中所有安装示例改为 DSH 实际要求的 `dsh plugin --profile web add ...`；新增 Release tarball 离线安装方式与 8787 端口占用时的安全降级说明。
- **防回归守卫**：`scripts/verify-bundle.mjs` 新增检查，禁止 `prepare` / `prepack` / `preinstall` / `install` / `postinstall` 等安装期脚本再次混入；同时校验 npm pack 产物包含入口、补丁、图标与 locale。
- **真实 DSH 运行时验证**：使用 `@deepseek-ai/dsh@0.4.0-rc.2`（Node 24.24.0）完成安装、`--dump-config` 组合检查、`dsh web` 启动与网关 `:8787` 就绪验证，结果记录在 `docs/dsh-runtime-validation.md`。
- 版本同步至 `2.0.2`（后端健康检查、插件 Monorepo 各包与文档）。

## v2.0.1 (2026-12-30) · 跨目录启动与测试健壮性

- **后端不再依赖启动目录**：`server/app/main.py` 的静态站点、静态资源与旧控制台改为基于 `server/` 文件位置定位。此前从仓库根目录启动或运行测试会因为相对路径找不到 `app/static`；现在任意工作目录启动 FastAPI 都能正确提供 Signal Desk 门户与静态资源。
- **根目录一条命令跑测试**：新增仓库根 `pytest.ini`（`pythonpath = server`、`testpaths = server/tests`），`python3 -m pytest -q` 与 `cd server && python3 -m pytest tests -q` 都可直接跑完 14 项后端测试。
- **接入文档说清托管边界**：README 明确说明网站接入推荐使用自托管 FastAPI 后端（或 iframe 门户）；Supabase Edge 轻量版仅覆盖注册/登录/余额/签到/兑换/基础 Key 管理与代理，v2 的会话令牌与改密、邀请统计、Key 轮换与额度白名单、用量导出和完整管理后台需使用自托管后端，避免对接时误判能力范围。
- 版本同步至 `2.0.1`（后端健康检查、插件 Monorepo 各包与文档）。

## v2.0.0 (2026-12-30) · Signal Desk

一次面向真实使用体验的全面升级：门户站点整体重写为 **Signal Desk** 设计语言，后端补齐会话令牌、邀请、连续签到、Key 轮换、用量分析与批量运营能力，插件同步适配 v2 会话令牌。

### 门户站点 2.0（`server/site/` 整体重写）
- **Signal Desk 视觉系统**：暖纸浅色 / 墨绿深色两套主题 + 跟随系统三态；网格底纹、衬线大标题、信号橙与青绿点色；全部使用内联 SVG 线性图标，无 emoji、无外部 CDN，单页零构建。
- **九大板块**：总览、模型广场、在线对话、API Key、用量统计、额度中心、接入文档、服务状态、管理后台。
- **在线对话升级**：多会话本地保存（按用户隔离）、SSE 流式输出、思考过程（`reasoning_content`）折叠展示、Markdown 标题 / 列表 / 表格 / 代码块一键复制 / 引用、重新生成、复制回复、生成参数（温度 / 思考强度 / 系统提示词）。
- **模型广场**：关键词搜索、线路筛选、能力标签、收藏、模型详情弹窗（线路、价格、能力、一键用此模型对话）。
- **API Key 管理**：创建弹窗（名称 / 有效期 / 额度 / 模型白名单模板）、一键轮换密钥（保留额度与白名单）、启停、删除，全部使用页内确认，不依赖原生弹窗。
- **用量分析**：近 7 / 30 / 90 天切换；花费 / Token / 请求柱状图；按模型、按 API Key、按接口、按上游线路四维拆分；一键导出带 BOM 的 CSV。
- **额度中心**：余额大字卡片、签到日历、连续签到与本月签到天数、邀请码 / 邀请链接一键复制、邀请记录、兑换码、流水分类筛选。
- **接入文档**：6 个代码示例页签（cURL / Python / Node.js / Claude Code / Anthropic 等）与 12 个常用客户端预设（Cherry Studio、Chatbox、Cursor、Cline / Roo Code、Dify、LobeChat 等）。
- **管理后台**：数据概览（8 项指标 + 近 14 天调用次数与花费双柱状图 + 今日热门模型）、用户搜索 / 调账 / 启停、兑换码单个与批量生成（1–100 个）、系统设置（站名、公告、条款、价格、签到、邀请、注册开关等）、调用日志。
- **账号与体验**：注册支持邀请码；账号设置弹窗（改邮箱 / 改密码 / 退出）；`Ctrl+K` 命令面板；桌面侧栏、移动端底部导航 + 抽屉、`?embed=1` 嵌入模式；桌面 / 移动端均无横向溢出。
- **细节打磨**：修复小屏底部导航被表格遮挡、代码块复制按钮遮挡文字、移动端聊天工具栏与输入框提示、登录态切换后用量缓存不刷新等问题。

### 账号与安全
- **会话令牌与 API Key 分离**：登录签发 7 天 `xkb_sess_*` 会话令牌（含用户、令牌版本指纹与过期时间），`access_token` 用于门户与插件面板；`/auth/login` 不再轮换已有 API Key，仅当账号没有可用 Key 时自动创建一把。
- 新增 `POST /auth/logout`、`PATCH /auth/profile`、`POST /auth/change-password`、`GET /auth/referral`；改密后旧会话令牌立即失效，已有 API Key 不受影响。
- 会话令牌同样可用于 `/v1/chat/completions` 与 `/v1/messages`（门户在线对话不再依赖轮换 Key），API Key 仍可用于全部 OpenAI / Anthropic 客户端。
- 支持在管理后台关闭新用户注册（`registration_enabled`）；关闭后注册接口返回 403，已注册用户不受影响。

### 增长与运营
- **邀请注册**：新用户注册可填邀请码，邀请人与被邀请人各得 `INVITE_BONUS`（默认 0.5 元），写入 `llm_referrals` 表并展示邀请记录。
- **签到增强**：`/auth/balance` 返回连续签到天数、本月签到次数、签到日期与累计邀请奖励。
- **Key 轮换**：`POST /auth/keys/{id}/rotate` 只重置密钥（旧密钥立即失效），保留名称、额度、有效期与模型白名单。
- **批量兑换码**：`POST /admin/redeem-codes/batch` 一次生成 1–100 个兑换码，统一面额、次数、有效期与备注。

### 计费与可观测
- 用量汇总新增输入 / 输出 Token 分别统计、平均延迟、成功率、活跃天数、峰值日、按 Key / 接口拆分、每日错误数；`GET /auth/usage/export` 导出 CSV。
- 管理端统计新增累计指标、近 7 天新增用户、近 14 天趋势与今日 Token。
- 服务健康检查返回 `version: 2.0.0` 与能力清单（会话令牌、账号设置、邀请、用量导出、Key 轮换、门户会话鉴权等）。

### 插件与客户端
- `client.js` 适配 v2 登录响应：优先保存 `access_token` 会话令牌（同时写入 `proxy_key` 兼容旧逻辑），退出登录时调用 `/auth/logout` 并清理本地令牌。
- 插件包与 npm 包版本统一升至 `2.0.0`。

### 验证与文档
- 后端：`pytest` 14 项全部通过（新增会话 / 改密 / 门户对话 / 邀请 / 签到统计 / Key 轮换 / 用量汇总 / CSV / 批量兑换 / 系统设置 / 关闭注册等覆盖）。
- 门户：桌面 1440×900 + 移动 390×844 + 嵌入模式全链路 E2E 通过，0 页面错误、0 控制台错误、0 请求失败、移动端 0 横向溢出。
- 插件：`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm verify:bundle` 全部通过，并构建发布包 `schvinkk-dsh-xiaokai-token-bank-2.0.0.tgz`。
- 文档：重写 README / 本 CHANGELOG / 后端 README，新增门户使用指南；重绘横幅与架构图，新增 14 张真实门户截图（桌面浅色 / 深色 + 移动端）。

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
