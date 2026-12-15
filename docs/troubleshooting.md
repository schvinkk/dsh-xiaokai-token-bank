# Troubleshooting

## The plugin does not appear in the active DSH profile

1. Confirm the install command completed successfully.
2. Inspect the composed profile with:
   ~~~bash
   dsh --profile <profile> --dump-config
   ~~~
3. Confirm the bundle name and the dsh-model-gateway plugin row appear in the output.
4. Restart the profile after installation. Bundle installation changes the profile composition; it does not hot-inject a new package into an already running process.

## pnpm blocks the Git install build

A Git install runs the package prepare script to compile the TypeScript workspace. pnpm 10+ may block this until explicitly approved.

- Copy the exact package key printed by pnpm into the profile's pnpm-workspace.yaml under allowBuilds.
- Retry the same install command.
- Do not enable arbitrary build scripts globally. Review the repository and pin the install to a reviewed commit SHA.

The repository's own pnpm workspace explicitly allows the esbuild dependency required by the test/build toolchain.

## Plugin startup reports missing credentials

The DSH process must receive both values before the profile starts:

- GATEWAY_API_KEYS: one or more comma-separated client API keys, each at least 24 characters.
- DSH_ADAPTER_TOKEN: a different secret for the internal Adapter Bridge, at least 24 characters.

The plugin also loads .env from the DSH process working directory. Confirm that the file is in the directory DSH actually uses, and do not commit it.

## Port already in use

Default ports are 8787 (Gateway) and 8788 (Adapter). Close the process already using the port or set GATEWAY_PORT / DSH_ADAPTER_PORT to unused ports. Both services are restricted to loopback in this Alpha build.

## /health works but /ready returns 503

/health checks only whether the Gateway process is alive. /ready checks the Adapter Bridge.

- Inspect the DSH startup log for Adapter bind errors or plugin lifecycle failures.
- Confirm the DSH plugin has injected the llm service.
- Confirm the Adapter Bridge is listening on the configured host and port.
- Confirm DSH_ADAPTER_TOKEN matches the Gateway's token configuration exactly.

## /v1/models is empty or a model is missing

The model list reflects what DSH currently reports from listProviders() and listModels(provider). Check that the provider is configured and the model is available in DSH first.

DSH_MANUAL_MODELS can add a catalog entry for a model omitted by discovery, but it does not create a provider, authenticate a provider, or make an unavailable model callable.

## 401 authentication error

- OpenAI-style clients may send Authorization: Bearer YOUR_GATEWAY_API_KEY or x-api-key.
- Anthropic-style clients may send x-api-key.
- Use a value from GATEWAY_API_KEYS, not DSH_ADAPTER_TOKEN.
- Do not paste keys into logs or support requests.

## 400 unsupported parameter or content

This Alpha build deliberately rejects unsupported inputs instead of silently discarding them. Image/file inputs, OpenAI response_format, non-default top_p, forced tool_choice, Anthropic thinking controls and non-auto tool_choice are not implemented yet. Remove the unsupported parameter or use a text-only request.

## 502 upstream DSH error

The Gateway is reachable but DSH Runtime failed the model request. Check the DSH log for the provider error, confirm the same model can be called inside DSH, and retry with a known-working provider/model pair. Do not include account credentials in diagnostic logs.

## Streaming client shows no output

- Set stream to true.
- Use an SSE-capable client and parse data frames rather than treating the response as a single JSON object.
- OpenAI streaming ends with the literal data: [DONE] sentinel.
- Anthropic streaming uses event: and data: frames.
- If the client disconnects, cancellation is forwarded to DSH; actual cancellation still depends on the provider adapter.

## Uninstall

Remove the package from the same profile, then restart DSH:

~~~bash
dsh plugin --profile <profile> remove @schvinkk/dsh-model-gateway
~~~
