# Architecture

## Distribution model

The repository is a pnpm monorepo distributed as one DSH Bundle package. The root package.json declares cordis.patch.yml, the root plugin entry and the supported DSH / Node engine range. The bundle patch inserts the plugin row and injects the DSH llm service.

## Runtime components

### DSH Host Plugin — packages/dsh-plugin

Exports the Cordis plugin name, inject and apply(ctx) entry. On activation it:
1. Loads environment configuration and validates both independent secrets.
2. Starts the Adapter Bridge.
3. Starts Gateway Core after the Adapter is listening.
4. Closes both servers when the DSH plugin effect is disposed.

### Adapter Bridge — packages/dsh-adapter

Runs in the DSH host process. It calls the current DSH LLM runtime contract:
- ctx.llm.listProviders()
- ctx.llm.listModels(provider)
- ctx.llm.stream(options)

It converts model catalog entries, request messages and streaming chunks into the Gateway's canonical contracts. The internal HTTP bridge is loopback-only by default and protected by a dedicated Bearer token.

Internal routes:
- GET /internal/health
- GET /internal/models
- POST /internal/generate — NDJSON stream

### Gateway Core — packages/gateway-core

Runs in the same DSH process but as an independent HTTP server. It authenticates callers, validates supported request fields, maps OpenAI / Anthropic requests to canonical messages, and converts normalized events to public responses.

It exposes startGatewayServer(config) so the DSH plugin can own its lifecycle. The CLI entry remains available for standalone development.

### Shared Contracts — packages/shared

Defines canonical messages, tool calls, model descriptors, adapter interfaces and normalized events. DSH-specific message types stay in the adapter package.

## Request lifecycle

1. Client sends an authenticated OpenAI- or Anthropic-shaped request.
2. Gateway validates the model ID and supported request parameters.
3. Gateway posts a canonical request to the local Adapter Bridge.
4. Adapter calls DSH Runtime ctx.llm.stream with provider, model, messages, tools and AbortSignal.
5. DSH performs the actual upstream request using its configured Provider integration.
6. Adapter normalizes DSH block, delta, usage and finish events to NDJSON.
7. Gateway maps the event stream to OpenAI SSE or Anthropic SSE, or assembles a non-stream response.

## Trust boundaries

- Client → Gateway: Gateway API Key.
- Gateway → Adapter: a separate Adapter token.
- Adapter → DSH: in-process host API.
- DSH → upstream provider: entirely managed by DSH.

The Gateway never stores provider credentials and does not execute model-requested tools. Tool calls are protocol data returned to the calling client/agent.

## Compatibility constraints

The adapter is written against the currently documented DSH 0.3.x LLM shape: provider/model catalog entries, identity-bearing durable messages, identity-free user request inputs, content blocks, and a terminal finish reason object. Runtime API shape and plugin lifecycle still require end-to-end validation against the exact DSH build being used.

## Deliberate limitations

Image/file inputs are rejected rather than silently discarded until they can be translated through DSH's durable attachment service. Provider-specific fields not represented in the DSH-neutral GenerateOptions are either rejected or omitted only where the API default is equivalent. Rate limiting, retry policy, TLS termination and remote access controls are deployment responsibilities in this Alpha release.
