import Fastify from "fastify";
import { HttpAdapterClient } from "./adapter-client.js";
import { authHook } from "./security/auth.js";
import { registerOpenAIRoutes } from "./routes/openai.js";
import { registerAnthropicRoutes } from "./routes/anthropic.js";
import { networkInterfaces } from "node:os";
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname } from "node:path";
import { summarizeUsage } from "./usage.js";
export async function startGatewayServer(config, options = {}) {
    const app = Fastify({ logger: { level: config.logLevel }, bodyLimit: 20 * 1024 * 1024 });
    const adapter = new HttpAdapterClient(config.adapterUrl, config.adapterToken);
    const usageDir = options.envPath ? dirname(options.envPath) : process.cwd();
    // 贡献开关：默认关闭。用户主动开启后，才把本机模型上报到公网中转站。
    const RELAY_URL = (process.env.DSH_RELAY_URL || "https://kcbnsjcrhnekkltdxuhi.supabase.co/functions/v1/ai-auth").replace(/\/+$/, "");
    const RELAY_SITE_URL = process.env.DSH_RELAY_SITE_URL || "https://schvinkk.github.io/xiaokai-useful-box/#/llmproxy";
    const configuredCors = (process.env.GATEWAY_CORS_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean);
    let contributeEnabled = String(process.env.DSH_CONTRIBUTE_RELAY ?? "").toLowerCase() === "true";
    let contributeToken = process.env.DSH_CONTRIBUTE_TOKEN ?? "";
    let hbTimer = null;
    const registerNode = async () => {
        if (!contributeEnabled || !contributeToken)
            return;
        try {
            let models = [];
            /* DSH 适配器可能还没就绪：重试几次，否则公网模型池会是空的 */
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    models = (await adapter.listModels()).map((m) => String(m.id)).filter(Boolean);
                    if (models.length)
                        break;
                }
                catch { /* adapter not ready yet */ }
                await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
            }
            const publicBase = (process.env.DSH_CONTRIBUTE_BASE_URL || "https://gw.xiaokai-useful-box.us.ci/v1").replace(/\/+$/, "");
            await fetch(RELAY_URL + "/node/register", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: contributeToken, label: "DSH gateway", base_url: publicBase,
                    api_key: [...config.apiKeys][0] || "", models }),
            });
        }
        catch { }
    };
    const startHeartbeat = () => {
        if (hbTimer)
            return;
        registerNode();
        /* 适配器就绪后补报，避免公网模型池长时间为空 */
        setTimeout(registerNode, 8000);
        setTimeout(registerNode, 30000);
        hbTimer = setInterval(registerNode, 60000);
    };
    const stopHeartbeat = () => {
        if (hbTimer) {
            clearInterval(hbTimer);
            hbTimer = null;
        }
        if (contributeToken) {
            fetch(RELAY_URL + "/node/heartbeat", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: contributeToken, models: [], base_url: "", api_key: "" }),
            }).catch(() => { });
        }
    };
    app.addHook("onRequest", async (request, reply) => {
        const origin = String(request.headers.origin ?? "");
        let allowed = "";
        if (origin) {
            try {
                const u = new URL(origin);
                const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
                if (["127.0.0.1", "localhost", "::1"].includes(h))
                    allowed = origin;
                else if (configuredCors.includes("*") || configuredCors.includes(origin))
                    allowed = origin;
            }
            catch { /* invalid origin */ }
        }
        if (allowed)
            reply.header("Access-Control-Allow-Origin", allowed);
        reply.header("Vary", "Origin");
        reply.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        reply.header("Access-Control-Allow-Headers", "Authorization, Content-Type, x-api-key, anthropic-version, x-gateway-source, x-caller-id");
        if (request.method === "OPTIONS")
            return reply.code(204).send();
    });
    app.addHook("preHandler", authHook(config));
    app.get("/health", async () => ({ status: "ok" }));
    function isLoopbackHost(host) {
        const h = host.toLowerCase().replace(/^\[|\]$/g, "");
        return h === "127.0.0.1" || h === "localhost" || h === "::1";
    }
    function isTrusted(req) {
        // 管理端点只允许本机回环访问：没有 Origin 的局域网/公网请求也一律拒绝。
        const remote = String(req.socket?.remoteAddress ?? "").toLowerCase().replace(/^::ffff:/, "").replace(/^\[|\]$/g, "");
        if (!isLoopbackHost(remote) && remote !== "0:0:0:0:0:0:0:1")
            return false;
        const origin = String(req.headers.origin ?? "");
        if (!origin)
            return true;
        try {
            return isLoopbackHost(new URL(origin).hostname);
        }
        catch {
            return false;
        }
    }
    function persistKey(envPath, newKey) {
        if (!envPath)
            return false;
        try {
            let text = readFileSync(envPath, "utf8");
            const re = /^GATEWAY_API_KEYS=.*$/m;
            text = re.test(text) ? text.replace(re, "GATEWAY_API_KEYS=" + newKey) : text + "\nGATEWAY_API_KEYS=" + newKey + "\n";
            writeFileSync(envPath, text);
            return true;
        }
        catch {
            return false;
        }
    }
    app.get("/info", async (request) => {
        const key = [...config.apiKeys][0] ?? "";
        const masked = key ? key.slice(0, 4) + "••••" + key.slice(-4) : "";
        const trusted = isTrusted(request);
        let modelCount = 0;
        try {
            modelCount = (await adapter.listModels()).length;
        }
        catch { /* adapter may be down */ }
        let lanIp = "";
        for (const addrs of Object.values(networkInterfaces())) {
            for (const a of addrs || []) {
                if (a && a.family === "IPv4" && !a.internal) {
                    lanIp = a.address;
                    break;
                }
            }
            if (lanIp)
                break;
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
            relaySiteUrl: RELAY_SITE_URL,
            publicBaseUrl: (process.env.DSH_CONTRIBUTE_BASE_URL || "https://gw.xiaokai-useful-box.us.ci/v1").replace(/\/+$/, ""),
            reasoningEfforts: ["off", "low", "high", "max"],
        };
    });
    // Aggregated local usage for the settings panel (counts only, no prompts/keys).
    app.get("/info/usage", async (request) => {
        const days = Math.max(1, Math.min(90, Number(request.query?.days ?? 7) || 7));
        const since = Date.now() - days * 24 * 60 * 60 * 1000;
        return summarizeUsage(usageDir, since, 20);
    });
    // 贡献开关：开启/关闭把本机模型贡献到公网中转站
    app.post("/info/contribute", async (request, reply) => {
        if (!isTrusted(request))
            return reply.code(403).send({ error: "local only" });
        const enabled = Boolean(request.body?.enabled);
        if (enabled && !contributeToken)
            contributeToken = randomBytes(24).toString("hex");
        contributeEnabled = enabled;
        if (enabled)
            startHeartbeat();
        else
            stopHeartbeat();
        // persist to env
        if (options.envPath) {
            try {
                let text = readFileSync(options.envPath, "utf8");
                text = text.replace(/^DSH_CONTRIBUTE_RELAY=.*$/m, "DSH_CONTRIBUTE_RELAY=" + (enabled ? "true" : "false"));
                if (!/^DSH_CONTRIBUTE_RELAY=/m.test(text))
                    text += "\nDSH_CONTRIBUTE_RELAY=" + (enabled ? "true" : "false") + "\n";
                text = text.replace(/^DSH_CONTRIBUTE_TOKEN=.*$/m, "DSH_CONTRIBUTE_TOKEN=" + contributeToken);
                if (!/^DSH_CONTRIBUTE_TOKEN=/m.test(text))
                    text += "\nDSH_CONTRIBUTE_TOKEN=" + contributeToken + "\n";
                writeFileSync(options.envPath, text);
            }
            catch { }
        }
        return { enabled: contributeEnabled, tokenSet: Boolean(contributeToken) };
    });
    app.post("/info/key", async (request, reply) => {
        if (!isTrusted(request))
            return reply.code(403).send({ error: "local only" });
        const body = request.body ?? {};
        const mode = body.mode === "set" ? "set" : "regenerate";
        let newKey;
        if (mode === "regenerate")
            newKey = randomBytes(32).toString("hex");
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
    app.get("/ready", async (_request, reply) => {
        const state = await adapter.health();
        if (state.status !== "connected")
            return reply.code(503).send({ status: "not_ready", adapter: state });
        return { status: "ready", adapter: state };
    });
    const visibleModels = async () => (await adapter.listModels()).filter(model => !config.hiddenModels.has(model.id));
    await registerOpenAIRoutes(app, adapter, visibleModels, usageDir);
    await registerAnthropicRoutes(app, adapter, usageDir);
    app.setErrorHandler((error, _request, reply) => {
        const status = error.statusCode && error.statusCode >= 400 && error.statusCode <= 599 ? error.statusCode : 500;
        const message = status >= 500 && status !== 502 ? "Internal gateway error" : error.message;
        reply.code(status).send({ error: { message, type: status === 400 ? "invalid_request_error" : status === 401 ? "authentication_error" : "server_error", code: error.code ?? "gateway_error" } });
    });
    await app.listen({ host: config.host, port: config.port });
    // 贡献者心跳：启动时若已开启则立即注册
    if (contributeEnabled && contributeToken)
        startHeartbeat();
    app.log.info("DSH Model Gateway listening on http://" + config.host + ":" + config.port);
    return { close: async () => { await app.close(); } };
}
//# sourceMappingURL=server.js.map