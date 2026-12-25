import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import type { Config } from "./config.js";
import { HttpAdapterClient } from "./adapter-client.js";
import { RemoteRelay } from "./relay-client.js";
import { authHook } from "./security/auth.js";
import { corsOrigin } from "./cors.js";
import { registerOpenAIRoutes } from "./routes/openai.js";
import { registerAnthropicRoutes } from "./routes/anthropic.js";
import { networkInterfaces } from "node:os";
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname } from "node:path";
import { summarizeUsage, usageFilePath } from "./usage.js";
export async function startGatewayServer(config: Config, options: { envPath?: string } = {}) {
  const app = Fastify({ logger: { level: config.logLevel }, bodyLimit: 20 * 1024 * 1024 });
  const adapter = new HttpAdapterClient(config.adapterUrl, config.adapterToken);
  const relay = new RemoteRelay(config.remoteBaseUrl, config.remoteApiKey, config.remoteUsername);
  /** auto：填了线上 Key 就走线上；local/remote 为强制模式。 */
  const remoteActive = () => config.upstreamMode === "remote" || (config.upstreamMode === "auto" && Boolean(config.remoteApiKey));
  const usageDir = options.envPath ? dirname(options.envPath) : process.cwd();
  // 贡献开关：默认关闭。用户主动开启后，才把本机模型上报到公网中转站。
  const RELAY_URL = "https://kcbnsjcrhnekkltdxuhi.supabase.co/functions/v1/ai-auth";
  let contributeEnabled = String(process.env.DSH_CONTRIBUTE_RELAY ?? "").toLowerCase() === "true";
  let contributeToken = process.env.DSH_CONTRIBUTE_TOKEN ?? "";
  let hbTimer: ReturnType<typeof setInterval> | null = null;
  const registerNode = async () => {
    if (!contributeEnabled || !contributeToken) return;
    try {
      let models: string[] = [];
      try { models = (await adapter.listModels()).map((m: any) => String(m.id)).filter(Boolean); } catch {}
      const publicBase = process.env.DSH_CONTRIBUTE_BASE_URL || ("https://gateway.xiaokai-useful-box.us.ci/v1");
      await fetch(RELAY_URL + "/node/register", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: contributeToken, label: "DSH gateway", base_url: publicBase,
          api_key: [...config.apiKeys][0] || "", models }),
      });
    } catch {}
  };
  const startHeartbeat = () => {
    if (hbTimer) return;
    registerNode();
    hbTimer = setInterval(registerNode, 60000);
  };
  const stopHeartbeat = () => {
    if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
    if (contributeToken) {
      fetch(RELAY_URL + "/node/heartbeat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: contributeToken, models: [], base_url: "", api_key: "" }),
      }).catch(() => {});
    }
  };

  app.addHook("onRequest", async (request, reply) => {
    const allowed = corsOrigin(String(request.headers.origin ?? ""));
    if (allowed) reply.header("Access-Control-Allow-Origin", allowed);
    reply.header("Vary", "Origin");
    reply.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    reply.header("Access-Control-Allow-Headers", "Authorization, Content-Type, x-api-key, anthropic-version, x-gateway-source, x-caller-id");
    if (request.method === "OPTIONS") return reply.code(204).send();
  });
  app.addHook("preHandler", authHook(config));
  app.get("/health", async () => ({ status: "ok" }));
  function isTrusted(req: FastifyRequest) {
    // 只信任 loopback 客户端。无 Origin 头不等于可信——curl/脚本同样不带 Origin。
    const ip = String(req.ip ?? "").replace(/^::ffff:/, "");
    if (ip === "::1" || ip.startsWith("127.")) return true;
    const origin = String(req.headers.origin ?? "");
    if (!origin) return false;
    try { const u = new URL(origin); const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, ""); return ["127.0.0.1", "localhost", "::1", "0.0.0.0"].includes(h); }
    catch { return false; }
  }
  function upsertEnv(envPath: string | undefined, name: string, value: string): boolean {
    if (!envPath) return false;
    try {
      let text = readFileSync(envPath, "utf8");
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp("^" + escaped + "=.*$", "m");
      if (re.test(text)) text = text.replace(re, name + "=" + value);
      else text = text.replace(/\s*$/, "") + "\n" + name + "=" + value + "\n";
      writeFileSync(envPath, text);
      return true;
    } catch { return false; }
  }
  function persistKey(envPath: string | undefined, newKey: string) {
    return upsertEnv(envPath, "GATEWAY_API_KEYS", newKey);
  }
  function persistRemoteAccount(apiKey: string, username: string) {
    config.remoteApiKey = apiKey;
    config.remoteUsername = username;
    relay.apiKey = apiKey;
    relay.username = username;
    process.env.REMOTE_API_KEY = apiKey;
    process.env.REMOTE_USERNAME = username;
    upsertEnv(options.envPath, "REMOTE_API_KEY", apiKey);
    upsertEnv(options.envPath, "REMOTE_USERNAME", username);
  }
  app.get("/info", async (request) => {
    const key = [...config.apiKeys][0] ?? "";
    const masked = key ? key.slice(0, 4) + "••••" + key.slice(-4) : "";
    const trusted = isTrusted(request);
    let modelCount = 0;
    try { modelCount = (await adapter.listModels()).length; } catch { /* adapter may be down */ }
    let lanIp = "";
    for (const addrs of Object.values(networkInterfaces())) {
      for (const a of addrs || []) {
        if (a && a.family === "IPv4" && !a.internal) { lanIp = a.address; break; }
      }
      if (lanIp) break;
    }
    const localBase = "http://127.0.0.1:" + config.port;
    const lanBase = lanIp ? ("http://" + lanIp + ":" + config.port) : localBase;
    return {
      gateway: localBase + "/v1",
      localAddress: localBase,
      localBaseUrl: localBase + "/v1",
      lanAddress: lanBase,
      lanBaseUrl: lanBase + "/v1",
      lanEnabled: config.host === "0.0.0.0",
      apiKey: trusted ? key : null,
      maskedKey: masked,
      keyConfigured: Boolean(key),
      trusted,
      modelCount,
      contributeEnabled,
      contributeTokenSet: Boolean(contributeToken),
      relayUrl: RELAY_URL,
      remoteBaseUrl: config.remoteBaseUrl,
      upstreamMode: config.upstreamMode,
      remoteActive: remoteActive(),
      remoteConfigured: relay.configured,
      remoteUsername: relay.username,
      reasoningEfforts: ["off", "low", "high", "max"],
    };
  });
  // Aggregated local usage for the settings panel (counts only, no prompts/keys).
  app.get("/info/usage", async (request) => {
    const days = Math.max(1, Math.min(90, Number((request.query as any)?.days ?? 7) || 7));
    const since = Date.now() - days * 24 * 60 * 60 * 1000;
    return summarizeUsage(usageDir, since, 20);
  });
  // 贡献开关：开启/关闭把本机模型贡献到公网中转站
  app.post<{ Body: { enabled?: boolean } }>("/info/contribute", async (request, reply) => {
    if (!isTrusted(request)) return reply.code(403).send({ error: "local only" });
    const enabled = Boolean(request.body?.enabled);
    if (enabled && !contributeToken) contributeToken = randomBytes(24).toString("hex");
    contributeEnabled = enabled;
    if (enabled) startHeartbeat(); else stopHeartbeat();
    // persist to env
    if (options.envPath) {
      try {
        let text = readFileSync(options.envPath, "utf8");
        text = text.replace(/^DSH_CONTRIBUTE_RELAY=.*$/m, "DSH_CONTRIBUTE_RELAY=" + (enabled ? "true" : "false"));
        if (!/^DSH_CONTRIBUTE_RELAY=/m.test(text)) text += "\nDSH_CONTRIBUTE_RELAY=" + (enabled ? "true" : "false") + "\n";
        text = text.replace(/^DSH_CONTRIBUTE_TOKEN=.*$/m, "DSH_CONTRIBUTE_TOKEN=" + contributeToken);
        if (!/^DSH_CONTRIBUTE_TOKEN=/m.test(text)) text += "\nDSH_CONTRIBUTE_TOKEN=" + contributeToken + "\n";
        writeFileSync(options.envPath, text);
      } catch {}
    }
    return { enabled: contributeEnabled, tokenSet: Boolean(contributeToken) };
  });

  app.post<{ Body: { mode?: string; key?: string } }>("/info/key", async (request, reply) => {
    if (!isTrusted(request)) return reply.code(403).send({ error: "local only" });
    const body = request.body ?? {};
    const mode = body.mode === "set" ? "set" : "regenerate";
    let newKey: string;
    if (mode === "regenerate") newKey = randomBytes(32).toString("hex");
    else {
      newKey = String(body.key ?? "").trim();
      if (newKey.length < 24 || newKey.startsWith("replace-with-") || newKey === "change-me-before-use" || newKey === config.adapterToken)
        return reply.code(400).send({ error: "invalid key" });
    }
    const ok = persistKey(options.envPath, newKey);
    config.apiKeys = new Set([newKey]);
    process.env.GATEWAY_API_KEYS = newKey;
    return { ok: true, key: newKey, persisted: ok, maskedKey: newKey.slice(0, 4) + "••••" + newKey.slice(-4) };
  });

  // ---------------- 线上中转站账号（仅本机 loopback 可操作） ----------------
  function relayError(reply: FastifyReply, result: { status: number; data: any }) {
    const message = String(result.data?.detail ?? result.data?.error ?? result.data?.message ?? "中转站请求失败（HTTP " + result.status + "）");
    return reply.code(result.status >= 400 && result.status < 600 ? result.status : 502).send({ error: message });
  }

  app.get("/info/account", async (request, reply) => {
    if (!isTrusted(request)) return reply.code(403).send({ error: "local only" });
    const base: Record<string, unknown> = {
      remoteBaseUrl: config.remoteBaseUrl,
      upstreamMode: config.upstreamMode,
      active: remoteActive(),
      configured: relay.configured,
      username: relay.username || null,
      account: null as null | Record<string, unknown>,
    };
    if (!relay.configured) return base;
    const [me, balance] = await Promise.allSettled([relay.me(), relay.balance()]);
    if (me.status === "fulfilled" && me.value.status >= 200 && me.value.status < 300) {
      base.account = { ...(me.value.data ?? {}), balance: balance.status === "fulfilled" && balance.value.status === 200 ? balance.value.data?.balance : me.value.data?.balance };
    } else if (me.status === "fulfilled" && me.value.status === 401) {
      // Key 已失效：清掉本地保存，避免一直用坏 Key 转发。
      persistRemoteAccount("", "");
      base.configured = false;
      base.username = null;
    }
    return base;
  });

  app.post<{ Body: { username?: string; email?: string; password?: string } }>("/info/account/register", async (request, reply) => {
    if (!isTrusted(request)) return reply.code(403).send({ error: "local only" });
    const body = request.body ?? {};
    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    if (username.length < 3 || password.length < 6) return reply.code(400).send({ error: "用户名至少 3 位，密码至少 6 位" });
    const result = await relay.register({ username, password, ...(body.email ? { email: String(body.email).trim() } : {}) });
    if (result.status < 200 || result.status >= 300 || !result.data?.api_key) return relayError(reply, result);
    persistRemoteAccount(String(result.data.api_key), String(result.data.username ?? username));
    return { ok: true, username: relay.username, balance: result.data.balance ?? 0, prefix: result.data.prefix ?? "" };
  });

  app.post<{ Body: { username?: string; password?: string } }>("/info/account/login", async (request, reply) => {
    if (!isTrusted(request)) return reply.code(403).send({ error: "local only" });
    const body = request.body ?? {};
    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    if (!username || !password) return reply.code(400).send({ error: "请输入用户名和密码" });
    const result = await relay.login({ username, password });
    if (result.status < 200 || result.status >= 300 || !result.data?.api_key) return relayError(reply, result);
    persistRemoteAccount(String(result.data.api_key), String(result.data.username ?? username));
    return { ok: true, username: relay.username, balance: result.data.balance ?? 0, prefix: result.data.prefix ?? "" };
  });

  app.post("/info/account/signin", async (request, reply) => {
    if (!isTrusted(request)) return reply.code(403).send({ error: "local only" });
    if (!relay.configured) return reply.code(401).send({ error: "尚未登录" });
    const result = await relay.signin();
    if (result.status < 200 || result.status >= 300) return relayError(reply, result);
    return result.data;
  });

  app.post("/info/account/logout", async (request, reply) => {
    if (!isTrusted(request)) return reply.code(403).send({ error: "local only" });
    persistRemoteAccount("", "");
    return { ok: true };
  });

  app.get("/ready", async (_request, reply) => {
    const state = await adapter.health();
    if (state.status !== "connected") return reply.code(503).send({ status: "not_ready", adapter: state });
    return { status: "ready", adapter: state };
  });
  const visibleModels = async () => (await adapter.listModels()).filter(model => !config.hiddenModels.has(model.id));
  await registerOpenAIRoutes(app, adapter, visibleModels, usageDir, { relay, active: remoteActive });
  await registerAnthropicRoutes(app, adapter, usageDir);
  app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, _request: FastifyRequest, reply: FastifyReply) => {
    const status = error.statusCode && error.statusCode >= 400 && error.statusCode <= 599 ? error.statusCode : 500;
    const message = status >= 500 && status !== 502 ? "Internal gateway error" : error.message;
    reply.code(status).send({ error: { message, type: status === 400 ? "invalid_request_error" : status === 401 ? "authentication_error" : "server_error", code: error.code ?? "gateway_error" } });
  });
  await app.listen({ host: config.host, port: config.port });
  // 贡献者心跳：启动时若已开启则立即注册
  if (contributeEnabled && contributeToken) startHeartbeat();
  app.log.info("DSH Model Gateway listening on http://" + config.host + ":" + config.port);
  return { close: async () => { await app.close(); } };
}
