import { once } from "node:events";
import { corsOrigin } from "./cors.js";
/**
 * 线上小K中转站客户端（Supabase Edge Function `ai-auth` 的公开合同）。
 *
 * 与本机 DSH Adapter 不同，这里转发的是已经是 OpenAI 兼容的远端服务，
 * 因此对话请求采用字节级透传（含 SSE 流、工具调用、用量），不做事件重映射，
 * 避免流式/工具字段在内部 GatewayEvent 模型里丢失。
 */
export class RemoteRelay {
    baseUrl;
    apiKey;
    username;
    constructor(baseUrl, apiKey = "", username = "") {
        this.baseUrl = baseUrl;
        this.apiKey = apiKey;
        this.username = username;
    }
    get configured() {
        return Boolean(this.apiKey);
    }
    authHeaders(extra = {}) {
        return {
            "content-type": "application/json",
            ...(this.apiKey ? { authorization: "Bearer " + this.apiKey } : {}),
            ...extra,
        };
    }
    async call(path, init = {}) {
        const response = await fetch(this.baseUrl + path, {
            ...init,
            headers: this.authHeaders(init.headers ?? {}),
            signal: init.signal ?? AbortSignal.timeout(20000),
        });
        const text = await response.text();
        let data = null;
        if (text) {
            try {
                data = JSON.parse(text);
            }
            catch {
                data = { raw: text };
            }
        }
        return { status: response.status, data };
    }
    async health() {
        return this.call("/health", { method: "GET" });
    }
    async register(input) {
        return this.call("/auth/register", {
            method: "POST",
            body: JSON.stringify({ accept_terms: true, ...input }),
        });
    }
    async login(input) {
        return this.call("/auth/login", { method: "POST", body: JSON.stringify(input) });
    }
    async me() {
        return this.call("/auth/me", { method: "GET" });
    }
    async balance() {
        return this.call("/auth/balance", { method: "GET" });
    }
    async signin() {
        return this.call("/auth/signin", { method: "POST" });
    }
    async listModels() {
        const { status, data } = await this.call("/v1/models", { method: "GET" });
        if (status < 200 || status >= 300)
            throw new Error("remote models HTTP " + status);
        const rows = Array.isArray(data?.data) ? data.data : [];
        return rows
            .filter((m) => m && typeof m.id === "string" && m.id)
            .map((m) => ({
            id: String(m.id),
            provider: String(m.owned_by ?? "remote"),
            source: "discovered",
            ...(m.name ? { displayName: String(m.name) } : {}),
        }));
    }
    /**
     * 把 OpenAI Chat Completions 请求原样转发到线上中转站，并把响应（含 SSE）透传回客户端。
     * 调用方必须已经在路由层判断当前处于 remote 模式。
     */
    async forwardChat(request, reply) {
        if (!this.apiKey) {
            reply.code(503).send({ error: { message: "尚未登录中转站账号，请先在设置面板注册或登录。", type: "authentication_error", code: "remote_account_missing" } });
            return;
        }
        const controller = new AbortController();
        request.raw.on("aborted", () => controller.abort());
        reply.raw.on("close", () => { if (!reply.raw.writableEnded)
            controller.abort(); });
        let upstream;
        try {
            upstream = await fetch(this.baseUrl + "/v1/chat/completions", {
                method: "POST",
                headers: this.authHeaders({
                    ...(request.headers["anthropic-version"] ? { "anthropic-version": String(request.headers["anthropic-version"]) } : {}),
                }),
                body: JSON.stringify(request.body ?? {}),
                signal: controller.signal,
            });
        }
        catch (error) {
            if (!controller.signal.aborted) {
                reply.code(502).send({ error: { message: "无法连接线上中转站：" + (error instanceof Error ? error.message : String(error)), type: "server_error", code: "remote_unreachable" } });
            }
            return;
        }
        reply.hijack();
        const origin = corsOrigin(String(request.headers.origin ?? ""));
        const headers = { "cache-control": "no-cache, no-transform", connection: "keep-alive" };
        if (origin) {
            headers["access-control-allow-origin"] = origin;
            headers.vary = "Origin";
        }
        upstream.headers.forEach((value, key) => {
            const lower = key.toLowerCase();
            if (["content-encoding", "content-length", "transfer-encoding", "connection"].includes(lower))
                return;
            headers[key] = value;
        });
        reply.raw.writeHead(upstream.status, headers);
        if (!upstream.body) {
            reply.raw.end(await upstream.text());
            return;
        }
        try {
            for await (const chunk of upstream.body) {
                if (controller.signal.aborted || reply.raw.destroyed)
                    break;
                const ok = reply.raw.write(Buffer.from(chunk));
                if (!ok)
                    await once(reply.raw, "drain");
            }
        }
        catch (error) {
            if (!controller.signal.aborted)
                reply.raw.destroy(error instanceof Error ? error : new Error(String(error)));
        }
        finally {
            if (!reply.raw.destroyed)
                reply.raw.end();
        }
    }
}
//# sourceMappingURL=relay-client.js.map