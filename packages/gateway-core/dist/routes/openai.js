import { randomUUID } from "node:crypto";
import { GatewayError } from "../errors.js";
import { formatOpenAISseData, parseOpenAI, openAIChunk, openAIMessage } from "../protocols/openai.js";
import { recordUsage, classifySource } from "../usage.js";
export async function registerOpenAIRoutes(app, adapter, visibleModels, usageDir) {
    function logUsage(req, requestId, model, events, started, status) {
        const u = events.find((e) => e && e.type === "usage") || {};
        const src = classifySource(req.headers, req.ip);
        recordUsage(usageDir, {
            requestId, ts: Date.now(), source: src,
            callerId: typeof req.headers["x-caller-id"] === "string" ? String(req.headers["x-caller-id"]) : undefined,
            model,
            promptTokens: Number(u.inputTokens ?? 0), completionTokens: Number(u.outputTokens ?? 0),
            totalTokens: Number(u.totalTokens ?? ((u.inputTokens ?? 0) + (u.outputTokens ?? 0))),
            status, latencyMs: Date.now() - started,
        });
    }
    app.get("/v1/models", async () => ({ object: "list", reasoning_efforts: ["off", "low", "high", "max"], data: (await visibleModels()).map(model => ({ id: model.id, object: "model", created: 0, owned_by: model.provider, ...(model.displayName ? { name: model.displayName } : {}), ...(model.description ? { description: model.description } : {}), ...(model.inputModalities ? { input_modalities: model.inputModalities } : {}), ...(model.provider === "deepseek-account" || model.provider === "deepseek" ? { reasoning_efforts: ["off", "low", "high", "max"], thinking: { supported: true, min_budget_tokens: 1024, max_budget_tokens: 32768 } } : {}) })) }));
    app.post("/v1/chat/completions", async (request, reply) => {
        const body = request.body ?? {}, parsed = parseOpenAI(body), id = "chatcmpl-" + randomUUID();
        const controller = new AbortController();
        request.raw.on("aborted", () => controller.abort());
        reply.raw.on("close", () => { if (!reply.raw.writableEnded)
            controller.abort(); });
        if (body.stream === true) {
            reply.hijack();
            reply.raw.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
            const write = (value) => { if (!controller.signal.aborted && !reply.raw.destroyed)
                reply.raw.write(formatOpenAISseData(value)); };
            const toolIndexes = new Map();
            let failed = false;
            write({ id, object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: parsed.model, choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }] });
            try {
                for await (const event of adapter.generate({ ...parsed, requestId: id }, controller.signal)) {
                    if (event.type === "error") {
                        failed = true;
                        write({ error: { message: event.message, type: "server_error", code: event.code ?? "dsh_runtime_error" } });
                        break;
                    }
                    let mapped = event;
                    if (event.type === "tool_call_start") {
                        if (!toolIndexes.has(event.index))
                            toolIndexes.set(event.index, toolIndexes.size);
                        mapped = { ...event, index: toolIndexes.get(event.index) };
                    }
                    else if (event.type === "tool_call_delta") {
                        if (!toolIndexes.has(event.index))
                            toolIndexes.set(event.index, toolIndexes.size);
                        mapped = { ...event, index: toolIndexes.get(event.index) };
                    }
                    const chunk = openAIChunk(mapped, id, parsed.model);
                    if (chunk && (event.type !== "usage" || body.stream_options?.include_usage === true))
                        write(chunk);
                }
                // [DONE] is a successful terminal marker. Never emit it after an in-band
                // adapter error, because clients may otherwise treat a failed stream as complete.
                if (!failed && !controller.signal.aborted && !reply.raw.destroyed)
                    reply.raw.write(formatOpenAISseData("[DONE]"));
            }
            catch (error) {
                if (!controller.signal.aborted) {
                    failed = true;
                    write({ error: { message: error instanceof Error ? error.message : "Adapter error", type: "server_error" } });
                }
            }
            finally {
                if (!reply.raw.destroyed)
                    reply.raw.end();
            }
            return;
        }
        const events = [];
        const started = Date.now();
        for await (const event of adapter.generate({ ...parsed, requestId: id }, controller.signal)) {
            events.push(event);
            if (event.type === "error")
                throw new GatewayError(event.message, 502, event.code ?? "dsh_runtime_error");
        }
        logUsage(request, id, parsed.model, events, started, "ok");
        return openAIMessage(events, parsed.model, id);
    });
}
//# sourceMappingURL=openai.js.map