# Changelog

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
