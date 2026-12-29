import { randomUUID } from "node:crypto";
import { GatewayError } from "../errors.js";
import { formatAnthropicSseEvent, parseAnthropic, anthropicResponse } from "../protocols/anthropic.js";
import { recordUsage, classifySource } from "../usage.js";
export async function registerAnthropicRoutes(app, adapter, usageDir) {
    function logUsage(req, requestId, model, events, started, status) {
        const u = events.find((e) => e && e.type === "usage") || {};
        const src = classifySource(req.headers, req.ip);
        recordUsage(usageDir, { requestId, ts: Date.now(), source: src,
            callerId: typeof req.headers["x-caller-id"] === "string" ? String(req.headers["x-caller-id"]) : undefined,
            model, promptTokens: Number(u.inputTokens ?? 0), completionTokens: Number(u.outputTokens ?? 0),
            totalTokens: Number(u.totalTokens ?? ((u.inputTokens ?? 0) + (u.outputTokens ?? 0))), status, latencyMs: Date.now() - started });
    }
    app.post("/v1/messages", async (request, reply) => {
        const body = request.body ?? {}, parsed = parseAnthropic(body), id = "msg_" + randomUUID().replaceAll("-", "");
        const controller = new AbortController();
        request.raw.on("aborted", () => controller.abort());
        reply.raw.on("close", () => { if (!reply.raw.writableEnded)
            controller.abort(); });
        if (body.stream === true) {
            reply.hijack();
            reply.raw.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
            const send = (event, data) => { if (!controller.signal.aborted && !reply.raw.destroyed)
                reply.raw.write(formatAnthropicSseEvent(event, data)); };
            send("message_start", { type: "message_start", message: { id, type: "message", role: "assistant", model: parsed.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } });
            const opened = new Map(), outputIndexes = new Map();
            const outputIndex = (sourceIndex) => {
                if (!outputIndexes.has(sourceIndex))
                    outputIndexes.set(sourceIndex, outputIndexes.size);
                return outputIndexes.get(sourceIndex);
            };
            let inputTokens = 0, outputTokens = 0, finish = "stop", failed = false;
            const startBlock = (sourceIndex, type, fields = {}) => {
                const index = outputIndex(sourceIndex);
                if (opened.has(index))
                    return index;
                opened.set(index, type);
                const block = type === "text" ? { type: "text", text: "" } : type === "thinking" ? { type: "thinking", thinking: "" } : { type: "tool_use", input: {}, ...fields };
                send("content_block_start", { type: "content_block_start", index, content_block: block });
                return index;
            };
            try {
                for await (const event of adapter.generate({ ...parsed, requestId: id }, controller.signal)) {
                    if (event.type === "text_delta") {
                        const index = startBlock(event.index ?? 0, "text");
                        send("content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text: event.text } });
                    }
                    else if (event.type === "reasoning_delta") {
                        const index = startBlock(event.index ?? 0, "thinking");
                        send("content_block_delta", { type: "content_block_delta", index, delta: { type: "thinking_delta", thinking: event.text } });
                    }
                    else if (event.type === "tool_call_start")
                        startBlock(event.index, "tool_use", { id: event.id, name: event.name });
                    else if (event.type === "tool_call_delta") {
                        const index = startBlock(event.index, "tool_use");
                        send("content_block_delta", { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: event.argumentsDelta } });
                    }
                    else if (event.type === "usage") {
                        inputTokens = event.inputTokens ?? inputTokens;
                        outputTokens = event.outputTokens ?? outputTokens;
                    }
                    else if (event.type === "finish")
                        finish = event.reason;
                    else if (event.type === "error") {
                        failed = true;
                        send("error", { type: "error", error: { type: "api_error", message: event.message, ...(event.code ? { code: event.code } : {}) } });
                        break;
                    }
                }
                if (!failed && !controller.signal.aborted) {
                    for (const index of opened.keys())
                        send("content_block_stop", { type: "content_block_stop", index });
                    const stop = [...opened.values()].includes("tool_use") || finish === "tool_calls" ? "tool_use" : finish === "length" ? "max_tokens" : "end_turn";
                    send("message_delta", { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: outputTokens, input_tokens: inputTokens } });
                    send("message_stop", { type: "message_stop" });
                }
            }
            catch (error) {
                if (!controller.signal.aborted) {
                    failed = true;
                    send("error", { type: "error", error: { type: "api_error", message: error instanceof Error ? error.message : "Adapter error" } });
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
        return anthropicResponse(events, parsed.model, id);
    });
}
//# sourceMappingURL=anthropic.js.map