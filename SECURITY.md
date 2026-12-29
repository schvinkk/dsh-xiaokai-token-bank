# Security

## Default network posture

- The public Gateway and private Adapter Bridge bind to loopback only in this Alpha release.
- Non-loopback Gateway hosts are rejected by configuration validation.
- The Adapter URL must point to a loopback host and use HTTP; remote Adapter URLs, embedded credentials, query strings and fragments are rejected.
- The Adapter Bridge must bind to loopback and must never be exposed directly to LAN or the public internet.

## Credentials

- Gateway API keys and the Adapter token must be independently generated, high-entropy secrets of at least 24 characters.
- Never reuse a DSH Provider credential as a Gateway key.
- Do not commit .env files or include secrets in Issues, logs, screenshots or bug reports.
- Provider credentials remain inside the DSH host; this project does not request or persist them.

## Tool execution

The Gateway returns tool-call data to the client. It does not execute tools or expose DSH internal tool execution permissions. The calling client/agent remains responsible for policy checks and execution.

## Reporting

Report security issues privately to the repository owner before public disclosure. Include sanitized reproduction steps and never send live credentials.
