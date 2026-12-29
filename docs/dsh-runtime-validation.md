# DSH Runtime Validation

**Status: source-level alignment completed; real DSH end-to-end validation remains pending.**

The adapter has been updated against the currently published DSH 0.3.x LLM contracts. This is not a substitute for loading the bundle in a real DSH profile.

## Target compatibility

| Component | Declared target |
| --- | --- |
| DSH | >=0.3.0-alpha.1 <0.4.0 |
| Node.js | ^24.22.3 || >=26.13.1 |
| pnpm | 11.28.5 |
| Bundle entry | root package.json → cordis.patch.yml |
| Plugin injection | llm |

## Source-level contract alignment

- listProviders() returns provider metadata with stable IDs.
- listModels(provider) returns model entries with provider, id, name and optional description/modalities.
- stream(options) accepts provider, model, RequestMessage history, optional system/tools/temperature/maxTokens/stop/signal.
- User request inputs may be identity-free; durable system/developer/assistant/tool messages carry IDs and source metadata.
- Stream chunks include block-start, text-delta, reasoning-delta, tool-call-delta, block-end, usage and terminal finish.
- Finish reasons are discriminated objects; error and aborted finishes carry a failure.
- Tool schemas use name, description and parameters.
- Message content uses structured blocks; image and file blocks refer to durable attachment objects.

## Real installation checklist

- [ ] Install with dsh plugin --profile <profile> add github:schvinkk/dsh-model-gateway.
- [ ] If pnpm blocks the Git dependency prepare script, allow the exact package key it reports and retry.
- [ ] Set independent GATEWAY_API_KEYS and DSH_ADAPTER_TOKEN in the DSH process environment.
- [ ] Start the profile and confirm the bundle loads without plugin lifecycle errors.
- [ ] Confirm the Gateway binds to 127.0.0.1:8787.
- [ ] Confirm the Adapter binds to 127.0.0.1:8788.
- [ ] Confirm GET /ready returns HTTP 200.
- [ ] Confirm GET /v1/models includes all expected providers/models.
- [ ] Complete one OpenAI non-stream text request.
- [ ] Complete one OpenAI streaming request and verify literal data: [DONE].
- [ ] Complete one Anthropic non-stream text request.
- [ ] Complete one Anthropic streaming request and verify event order.
- [ ] Complete one tool call through a client that executes the returned tool and submits its result.
- [ ] Verify invalid Gateway keys and Adapter tokens are rejected.
- [ ] Verify closing/restarting DSH closes/restarts both local servers.
- [ ] Verify client disconnect cancellation for at least one provider.

## Compatibility matrix

| DSH version | OS | Node | Plugin load | Discovery | Text | SSE | Tools | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Not yet tested | — | — | Pending | Pending | Pending | Pending | Pending | No real DSH E2E run recorded |

## Reporting

Record exact DSH build, OS, Node/pnpm versions, provider name, model ID, expected/actual results and sanitized logs. Never include API keys, provider credentials, account IDs or personal data.
