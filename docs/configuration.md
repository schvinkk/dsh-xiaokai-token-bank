# Configuration Reference

The DSH plugin reads environment variables from the DSH process. It also attempts to load a .env file from the process working directory. Never commit real secrets.

## Required secrets

| Variable | Required | Description |
| --- | --- | --- |
| GATEWAY_API_KEYS | Yes | Comma-separated API keys accepted by public Gateway routes. Each key must be at least 24 characters. |
| DSH_ADAPTER_TOKEN | Yes | Separate token for Gateway-to-Adapter authentication. Minimum 24 characters. |

Generate two different values with openssl rand -hex 32. Never reuse a provider credential.

## Gateway

| Variable | Default | Description |
| --- | --- | --- |
| GATEWAY_HOST | 127.0.0.1 | Public API bind address. Keep loopback for local use. |
| GATEWAY_PORT | 8787 | Public API port, 1–65535. |
| HIDDEN_MODELS | empty | Comma-separated exact model IDs hidden from /v1/models. |
| LOG_LEVEL | info | Fastify logger level. |

## Adapter Bridge

| Variable | Default | Description |
| --- | --- | --- |
| DSH_ADAPTER_HOST | 127.0.0.1 | Internal bridge bind address. Do not expose directly. |
| DSH_ADAPTER_PORT | 8788 | Internal bridge port, 1–65535. |
| DSH_ADAPTER_URL | http://127.0.0.1:8788 | Gateway's internal bridge URL. Change only when the topology requires it. |
| DSH_MANUAL_MODELS | empty | JSON array for models not returned by DSH catalog discovery. |

Manual model example:

~~~json
[
  { "provider": "my-provider", "id": "my-model", "displayName": "My Model" }
]
~~~

The exposed ID becomes my-provider/my-model. Manual declarations only add catalog entries; they do not create providers or make an unavailable model callable.

## Example environment

~~~dotenv
GATEWAY_HOST=127.0.0.1
GATEWAY_PORT=8787
GATEWAY_API_KEYS=replace-with-a-random-secret-of-at-least-24-characters
DSH_ADAPTER_URL=http://127.0.0.1:8788
DSH_ADAPTER_TOKEN=replace-with-a-different-random-secret
DSH_ADAPTER_HOST=127.0.0.1
DSH_ADAPTER_PORT=8788
HIDDEN_MODELS=
LOG_LEVEL=info
~~~

## Network exposure

Both services are restricted to loopback in this Alpha release. Non-loopback Gateway hosts and remote Adapter URLs are rejected. For remote clients, use a separately secured private tunnel or reverse proxy in front of the local Gateway; do not change the Adapter Bridge bind address. A first-party LAN/TLS mode is not implemented yet.
