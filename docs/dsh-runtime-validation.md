# DSH Runtime Validation

**Status: real DSH CLI installation, config composition, profile boot and local Gateway startup verified on 2026-12-30.**

本次验证使用真实发布的 `@deepseek-ai/dsh@0.4.0-rc.2` 与 Node.js 24.24.0（DSH 0.4.x 的 Node 要求为 `^24.22.3 || >=26.13.1`），在全新的 `DSH_HOME` 中从 GitHub 直接安装本仓库，不依赖任何本地构建或 `allowBuilds` 授权。

## Verified environment

| Component | Tested version / value |
| --- | --- |
| DSH | `@deepseek-ai/dsh@0.4.0-rc.2` (`dsh --version` → `0.4.0-rc.2`) |
| Node.js | `v24.24.0` |
| pnpm | `11.7.0`（DSH `dsh plugin` 内部调用） |
| OS | Linux x64（云主机） |
| Profile | 全新 `DSH_HOME` 下初始化 `web` profile |
| Install source | `github:schvinkk/dsh-xiaokai-token-bank`（main 分支合并 `#2` 后） |
| Bundle manifest | 根 `package.json` → `dsh.bundle.patch: ./cordis.patch.yml` |
| Plugin entry | `packages/dsh-plugin/lib/index.js`，`inject = ["llm"]` |

## Verified flow

1. **GitHub 直装成功，无需构建授权**：

   ```sh
   dsh plugin --profile web add github:schvinkk/dsh-xiaokai-token-bank
   ```

   结果：退出码 0，6.4 秒完成；`profiles/web/package.json` 的 `dsh.profile.bundles` 自动追加 `@schvinkk/dsh-xiaokai-token-bank`。不再出现 `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`（v2.0.1 及以前因 `prepare` 脚本触发）。

2. **组合配置包含组合包层**：

   ```sh
   dsh --profile web --dump-config
   ```

   输出包含：

   ```yaml
   # == @schvinkk/dsh-xiaokai-token-bank
   - id: dsh-xiaokai-token-bank
     name: '@schvinkk/dsh-xiaokai-token-bank'
   ```

3. **`dsh web` 真实启动，插件生命周期无报错**：

   ```sh
   dsh --profile web --no-open --port 18445
   ```

   - DSH Web 正常输出访问地址；
   - 插件在 profile 根目录自动生成 `profiles/web/.env`（权限 `0600`，含 64 位随机 Gateway API Key 与 Adapter Token）；
   - 日志出现 `DSH Model Gateway listening on http://0.0.0.0:8787`；
   - 无插件启动异常或未处理 Promise 拒绝。

4. **网关与 Adapter 就绪**：

   ```sh
   curl -H "Authorization: Bearer <GATEWAY_API_KEYS 第一项>" http://127.0.0.1:8787/ready
   ```

   返回：

   ```json
   {"status":"ready","adapter":{"status":"connected","providers":2,"models":0}}
   ```

   - 无 Key 请求 `/v1/models` 返回 `401 invalid_api_key`（鉴权生效）；
   - 带 Key 请求 `/v1/models` 返回 `200` 与 `{"object":"list","reasoning_efforts":["off","low","high","max"],"data":[]}`（全新 DSH 尚未配置模型，因此列表为空，符合预期）。

## 尚未在本环境验证的项目

以下项目需要真实配置好模型提供方的 DSH，留待发布后由持有凭据的维护者补充；在没有模型凭据的环境里不伪造通过结论：

- 通过 Gateway 完成 OpenAI 非流式 / SSE 流式对话（`POST /v1/chat/completions`）；
- 通过 Gateway 完成 Anthropic 非流式 / 流式对话（`POST /v1/messages`）；
- 含工具调用的完整多轮请求；
- 关闭 DSH 时 Adapter / Gateway 子服务的优雅关闭。

## Compatibility matrix

| DSH version | OS | Node | Plugin install | Config compose | Profile boot | Gateway ready | Text / SSE / Tools | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0.4.0-rc.2 | Linux x64 | 24.24.0 | Pass | Pass | Pass | Pass (`providers: 2`) | Pending real model | Install/load verified |
| 0.2.x – 0.3.x | — | — | Source-level only | — | — | — | — | 未在本轮实测；`engines.dsh` 声明支持 |

## Reporting

Record exact DSH build, OS, Node/pnpm versions, provider name, model ID, expected/actual results and sanitized logs. Never include API keys, provider credentials, account IDs or personal data.
