import Fastify from "fastify";
import { timingSafeEqual } from "node:crypto";
import { createDshEventState, discoverModels, normalizeDshEvent, sanitizeDshMessage, toDshOptions } from "./dsh-types.js";
function bearerToken(value) {
    const header = Array.isArray(value) ? String(value[0] ?? "") : String(value ?? "");
    return /^Bearer\s+(.+)$/i.exec(header)?.[1] ?? "";
}
function safeEqual(left, right) {
    const a = Buffer.from(left), b = Buffer.from(right);
    return a.length === b.length && timingSafeEqual(a, b);
}
export async function activateDshAdapter(ctx, options) {
    const host = options.host ?? "127.0.0.1", port = options.port ?? 8788;
    if (!["127.0.0.1", "localhost", "::1"].includes(host))
        throw new Error("DSH Adapter Bridge must bind to loopback only.");
    const app = Fastify({ logger: false, bodyLimit: 20 * 1024 * 1024 });
    const auth = async (request, reply) => {
        if (!safeEqual(bearerToken(request.headers.authorization), options.token))
            return reply.code(401).send({ error: "unauthorized" });
    };
    const getModels = async () => {
        const providers = ctx.llm.listProviders();
        const pairs = await Promise.all(providers.map(async (provider) => {
            try {
                return [provider.id, await ctx.llm.listModels(provider.id)];
            }
            catch {
                ctx.logger?.warn("Unable to list DSH models for provider " + provider.id + ".");
                return [provider.id, []];
            }
        }));
        return discoverModels(providers, new Map(pairs), options.manualModels);
    };
    app.addHook("preHandler", auth);
    app.get("/internal/health", async () => ({ status: "connected", providers: ctx.llm.listProviders().length, models: (await getModels()).length }));
    app.get("/internal/models", async () => ({ data: await getModels() }));
    app.post("/internal/generate", async (request, reply) => {
        const body = request.body;
        if (!body || typeof body.model !== "string" || !Array.isArray(body.messages))
            return reply.code(400).send({ error: "model and messages are required" });
        reply.hijack();
        reply.raw.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
        const controller = new AbortController();
        request.raw.on("aborted", () => controller.abort());
        reply.raw.on("close", () => { if (!reply.raw.writableEnded)
            controller.abort(); });
        const state = createDshEventState();
        let finished = false;
        const write = (event) => { if (!controller.signal.aborted && !reply.raw.destroyed)
            reply.raw.write(JSON.stringify(event) + "\n"); };
        try {
            for await (const raw of ctx.llm.stream(toDshOptions({ ...body, signal: controller.signal }))) {
                if (controller.signal.aborted)
                    break;
                for (const event of normalizeDshEvent(raw, state)) {
                    write(event);
                    if (event.type === "finish")
                        finished = true;
                }
            }
            if (!finished && !controller.signal.aborted)
                write({ type: "finish", reason: "stop" });
        }
        catch (error) {
            if (!controller.signal.aborted) {
                write({ type: "error", message: sanitizeDshMessage(error instanceof Error ? error.message : "DSH model call failed"), code: "dsh_runtime_error" });
                write({ type: "finish", reason: "error" });
            }
        }
        finally {
            if (!reply.raw.destroyed)
                reply.raw.end();
        }
    });
    await app.listen({ host, port });
    ctx.logger?.info("DSH Model Gateway Adapter Bridge listening on http://" + host + ":" + port);
    return { dispose: async () => { await app.close(); } };
}
//# sourceMappingURL=index.js.map