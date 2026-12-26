# Changelog

## v0.2.1

正式版（由 v0.2.1-alpha.7 固化，无破坏性改动）：

- 设置面板「中转站账号」区块（注册 / 登录 / 每日签到 / 退出，显示用户名与余额）转正
- 网关 `/info/account*` 本机代理接口、`sk_proxy_` Key 保存、`REMOTE_*` 配置与 `auto` 模式透传随正式版发布
- `.gitignore` 补齐 `packages/*/lib/`
- 测试：workspace 全部包通过（core / dsh-adapter / dsh-plugin）

> v0.2.1-alpha.7 仅作预发布保留；日常安装请用 `schvinkk-dsh-xiaokai-token-bank-0.2.1.tgz`。

## v0.2.1-alpha.7

打通插件与线上小K中转站账号体系（`https://xiaokai-useful-box.us.ci/ai`，Supabase Edge `ai-auth` 合同）。

### Added
- 设置面板新增「中转站账号」区块：注册 / 登录 / 每日签到 / 退出，显示用户名与余额。
- 网关新增 `/info/account*` 本机接口，代理线上 `auth/register|login|me|balance|signin`，登录后安全保存 `sk_proxy_` Key 到 `.env`。
- 新增 `REMOTE_BASE_URL` / `REMOTE_API_KEY` / `REMOTE_USERNAME` / `UPSTREAM_MODE` 配置；`auto` 模式下登录后对话与模型列表自动走线上中转站，未登录仍走本机 DSH 适配器。
- 线上模式下 `/v1/chat/completions` 与 `/v1/models` 直接透传（含 SSE 流式、工具调用与用量），不做事件重映射。

### Fixed
- `.gitignore` 补齐 `packages/*/lib/`，避免插件入口构建产物被误提交。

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
