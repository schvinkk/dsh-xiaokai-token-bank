# API Reference

Base URL: http://127.0.0.1:8787. All routes except the minimal liveness endpoint require a Gateway API Key. Accepted forms:

~~~http
Authorization: Bearer YOUR_GATEWAY_API_KEY
x-api-key: YOUR_GATEWAY_API_KEY
~~~

## GET /health

Unauthenticated liveness probe. Returns {"status":"ok"} and intentionally does not disclose provider/model details.

## GET /ready

Authenticated readiness probe. Returns Adapter health, provider count and discovered model count. Returns HTTP 503 when the Adapter Bridge is unavailable.

## GET /v1/models

Returns DSH-discovered models, excluding IDs in HIDDEN_MODELS.

~~~json
{
  "object": "list",
  "data": [
    {
      "id": "provider/model-id",
      "object": "model",
      "created": 0,
      "owned_by": "provider",
      "name": "Display name"
    }
  ]
}
~~~

Use the exact returned id in generation requests. Provider qualification prevents collisions between providers that use the same model ID.

## POST /v1/chat/completions

OpenAI-style Chat Completions. Supports text messages, assistant tool-call history, tool results, tool schemas, temperature, max token limits, stop sequences, and streaming.

~~~json
{
  "model": "provider/model-id",
  "messages": [
    { "role": "user", "content": "Summarize this project." }
  ],
  "stream": false,
  "temperature": 0.7,
  "max_tokens": 512
}
~~~

For tool use, provide standard tools: [{type:"function", function:{name,description,parameters}}]. The model's tool calls are returned to the client; the Gateway does not execute tools.

Streaming uses SSE data frames and ends with the literal data: [DONE] marker. Usage chunks are sent when stream_options.include_usage is true.

Not supported yet: image content, response_format, non-default top_p, forced/named tool_choice, and complete parity with every OpenAI extension. Reasoning may be surfaced in the non-standard reasoning_content extension field.

## POST /v1/messages

Anthropic-style Messages. Supports text, system text, tool-use history, tool-result messages, tool schemas, temperature, max tokens, stop sequences, and streaming.

~~~json
{
  "model": "provider/model-id",
  "max_tokens": 512,
  "system": "You are a concise assistant.",
  "messages": [
    { "role": "user", "content": "Explain this gateway." }
  ],
  "stream": false
}
~~~

Streaming uses Anthropic event names including message_start, content_block_start, content_block_delta, content_block_stop, message_delta and message_stop. Text, thinking and tool-use blocks are mapped from DSH event indexes.

Not supported yet: image/file blocks, explicit thinking budget controls, non-auto tool_choice, prompt caching semantics and complete client-specific header parity. Non-stream usage is included only when DSH emits it. Anthropic's streaming message_start requires an initial usage object, so it begins with zero counts; the final message_delta carries the actual DSH counts when available.

## Errors

- 400: malformed or unsupported request parameters/content.
- 401: missing or invalid Gateway API Key.
- 502: upstream DSH Runtime / Adapter generation failure.
- 500: internal Gateway failure.

Error response shape:

~~~json
{
  "error": {
    "message": "Human-readable error",
    "type": "server_error",
    "code": "dsh_runtime_error"
  }
}
~~~

## Cancellation and streaming

Client disconnects are propagated through AbortSignal to the Adapter and then to ctx.llm.stream. Actual provider cancellation depends on that provider's DSH adapter honoring the signal; verify it on the target DSH release.
