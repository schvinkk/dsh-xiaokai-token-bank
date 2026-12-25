import { GatewayError } from "./errors.js";
export type UpstreamMode = "auto" | "local" | "remote";
export interface Config {
  host: string;
  port: number;
  apiKeys: Set<string>;
  adapterUrl: string;
  adapterToken: string;
  hiddenModels: Set<string>;
  logLevel: string;
  /** 线上小K中转站 Base URL（含 /ai 前缀），账号与对话都走它。 */
  remoteBaseUrl: string;
  /** 用户在中转站注册/登录后拿到的 sk_proxy_ Key。 */
  remoteApiKey: string;
  remoteUsername: string;
  /** auto=有远端 Key 就走线上，否则走本机 DSH；local/remote 强制。 */
  upstreamMode: UpstreamMode;
}
export const DEFAULT_REMOTE_BASE_URL = "https://xiaokai-useful-box.us.ci/ai";
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const apiKeys = new Set((env.GATEWAY_API_KEYS ?? "").split(",").map(value => value.trim()).filter(Boolean));
  const adapterToken = env.DSH_ADAPTER_TOKEN ?? "";
  if (!apiKeys.size || [...apiKeys].some(key => key.length < 24 || key === "change-me-before-use" || key.startsWith("replace-with-"))) {
    throw new GatewayError("Set GATEWAY_API_KEYS to one or more independently generated secrets of at least 24 characters.", 500, "unsafe_configuration");
  }
  if (adapterToken.length < 24 || adapterToken === "change-this-adapter-token" || adapterToken.startsWith("replace-with-")) {
    throw new GatewayError("Set DSH_ADAPTER_TOKEN to a separate random secret of at least 24 characters.", 500, "unsafe_configuration");
  }
  if (apiKeys.has(adapterToken)) throw new GatewayError("GATEWAY_API_KEYS and DSH_ADAPTER_TOKEN must use different secrets.", 500, "unsafe_configuration");
  const port = Number(env.GATEWAY_PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new GatewayError("GATEWAY_PORT must be an integer from 1 to 65535.", 500, "invalid_configuration");
  const adapterUrl = (env.DSH_ADAPTER_URL ?? "http://127.0.0.1:8788").replace(/\/+$/, "");
  let parsed: URL;
  try { parsed = new URL(adapterUrl); } catch { throw new GatewayError("DSH_ADAPTER_URL must be a valid absolute URL.", 500, "invalid_configuration"); }
  if (parsed.protocol !== "http:") throw new GatewayError("DSH_ADAPTER_URL must use plain HTTP on loopback; remote HTTPS bridges are not supported in this Alpha build.", 500, "invalid_configuration");
  if (parsed.username || parsed.password || parsed.search || parsed.hash) throw new GatewayError("DSH_ADAPTER_URL must not contain credentials, query parameters or fragments.", 500, "invalid_configuration");
  const host = env.GATEWAY_HOST ?? "127.0.0.1";
  const loopbackHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
  const normalizedHost = host.trim().toLowerCase();
  const lanAllowed = String(env.GATEWAY_ALLOW_LAN ?? "").toLowerCase() === "true" || env.GATEWAY_ALLOW_LAN === "1";
  if (!loopbackHosts.has(normalizedHost) && !lanAllowed)
    throw new GatewayError("Gateway binding to a non-loopback host requires GATEWAY_ALLOW_LAN=true (API key auth is mandatory).", 500, "unsafe_network_binding");
  if (!loopbackHosts.has(normalizedHost) && lanAllowed && !["0.0.0.0", "::"].includes(normalizedHost) && !/^\d{1,3}(\.\d{1,3}){3}$/.test(normalizedHost))
    throw new GatewayError("GATEWAY_HOST must be 0.0.0.0, ::, or an IPv4 address when LAN access is enabled.", 500, "unsafe_network_binding");
  if (!loopbackHosts.has(parsed.hostname.toLowerCase())) throw new GatewayError("DSH_ADAPTER_URL must point to a loopback host; the Adapter token is not sent over remote HTTP.", 500, "unsafe_adapter_url");
  const remoteBaseUrl = (env.REMOTE_BASE_URL ?? DEFAULT_REMOTE_BASE_URL).trim().replace(/\/+$/, "");
  let remoteUrl: URL;
  try { remoteUrl = new URL(remoteBaseUrl); } catch { throw new GatewayError("REMOTE_BASE_URL must be a valid absolute URL.", 500, "invalid_configuration"); }
  if (remoteUrl.protocol !== "https:" && remoteUrl.protocol !== "http:") throw new GatewayError("REMOTE_BASE_URL must use http or https.", 500, "invalid_configuration");
  const remoteApiKey = (env.REMOTE_API_KEY ?? "").trim();
  const remoteUsername = (env.REMOTE_USERNAME ?? "").trim();
  const upstreamModeRaw = (env.UPSTREAM_MODE ?? "auto").trim().toLowerCase();
  const upstreamMode: UpstreamMode = upstreamModeRaw === "local" || upstreamModeRaw === "remote" ? upstreamModeRaw : "auto";
  return {
    host, port, apiKeys, adapterUrl, adapterToken,
    hiddenModels: new Set((env.HIDDEN_MODELS ?? "").split(",").map(value => value.trim()).filter(Boolean)),
    logLevel: env.LOG_LEVEL ?? "info",
    remoteBaseUrl, remoteApiKey, remoteUsername, upstreamMode,
  };
}
