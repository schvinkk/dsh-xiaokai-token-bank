import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AdapterClient, GatewayEvent } from "@dsh-gateway/shared";
import { randomUUID } from "node:crypto";
import { GatewayError } from "../errors.js";
import { formatOpenAISseData, parseOpenAI, openAIChunk, openAIMessage } from "../protocols/openai.js";
import { recordUsage, classifySource } from "../usage.js";
import { corsOrigin } from "../cors.js";
import type { RemoteRelay } from "../relay-client.js";
export interface RemoteRouteContext { relay: RemoteRelay; active: () => boolean }
export async function registerOpenAIRoutes(app: FastifyInstance, adapter: AdapterClient, visibleModels: () => Promise<any[]>, usageDir: string, remote?: RemoteRouteContext) {
  function logUsage(req: FastifyRequest, requestId: string, model: string, events: any[], started: number, status: "ok" | "error") {
    const u = events.find((e) => e && e.type === "usage") || {};
    const src = classifySource(req.headers as any, req.ip);
    recordUsage(usageDir, {
      requestId, ts: Date.now(), source: src,
      callerId: typeof (req.headers as any)["x-caller-id"] === "string" ? String((req.headers as any)["x-caller-id"]) : undefined,
      model,
      promptTokens: Number(u.inputTokens ?? 0), completionTokens: Number(u.outputTokens ?? 0),
      totalTokens: Number(u.totalTokens ?? ((u.inputTokens ?? 0) + (u.outputTokens ?? 0))),
      status, latencyMs: Date.now() - started,
    });
  }

  app.get("/v1/models", async (_request, reply) => {
    if (remote?.active()) {
      try {
        const remoteModels = await remote.relay.listModels();
        return { object: "list", data: remoteModels.map(model => ({ id: model.id, object: "model", created: 0, owned_by: model.provider, ...(model.displayName ? { name: model.displayName } : {}) })) };
      } catch (error) {
        // 线上不可用时回退本机模型，避免面板/客户端直接空掉。
        reply.header("x-remote-fallback", "1");
        app.log.warn("remote models unavailable, falling back to local adapter: " + (error instanceof Error ? error.message : String(error)));
      }
    }
    return { object: "list", reasoning_efforts: ["off", "low", "high", "max"], data: (await visibleModels()).map(model => ({ id: model.id, object: "model", created: 0, owned_by: model.provider, ...(model.displayName ? { name: model.displayName } : {}), ...(model.description ? { description: model.description } : {}), ...(model.inputModalities ? { input_modalities: model.inputModalities } : {}), ...(model.provider === "deepseek-account" || model.provider === "deepseek" ? { reasoning_efforts: ["off", "low", "high", "max"], thinking: { supported: true, min_budget_tokens: 1024, max_budget_tokens: 32768 } } : {}) })) };
  });
  app.post<{ Body: any }>("/v1/chat/completions", async (request, reply) => {
    // 线上中转站模式：请求/响应（含 SSE）原样透传，不经过本机 DSH 事件模型。
    if (remote?.active()) return remote.relay.forwardChat(request, reply);
    const body: any = request.body ?? {}, parsed = parseOpenAI(body), id = "chatcmpl-" + randomUUID();
    const controller = new AbortController();
    request.raw.on("aborted", () => controller.abort());
    reply.raw.on("close", () => { if (!reply.raw.writableEnded) controller.abort(); });
    const started = Date.now();
    if (body.stream === true) {
      reply.hijack();
      const origin = corsOrigin(String(request.headers.origin ?? ""));
      const cors = origin ? { "access-control-allow-origin": origin, vary: "Origin" } : {};
      reply.raw.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no", ...cors });
      const usageEvents: any[] = [];
      const write = (value: unknown) => { if (!controller.signal.aborted && !reply.raw.destroyed) reply.raw.write(formatOpenAISseData(value)); };
      const toolIndexes = new Map<number, number>();
      let failed = false;
      write({ id, object: "chat.completion.chunk", created: Math.floor(Date.now()/1000), model: parsed.model, choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }] });
      try {
        for await (const event of adapter.generate({ ...parsed, requestId: id }, controller.signal)) {
          if (event.type === "usage") usageEvents.push(event);
          if (event.type === "error") {
            failed = true;
            write({ error: { message: event.message, type: "server_error", code: event.code ?? "dsh_runtime_error" } });
            break;
          }
          let mapped = event;
          if (event.type === "tool_call_start") {
            if (!toolIndexes.has(event.index)) toolIndexes.set(event.index, toolIndexes.size);
            mapped = { ...event, index: toolIndexes.get(event.index)! };
          } else if (event.type === "tool_call_delta") {
            if (!toolIndexes.has(event.index)) toolIndexes.set(event.index, toolIndexes.size);
            mapped = { ...event, index: toolIndexes.get(event.index)! };
          }
          const chunk = openAIChunk(mapped, id, parsed.model);
          if (chunk && (event.type !== "usage" || body.stream_options?.include_usage === true)) write(chunk);
        }
        // [DONE] is a successful terminal marker. Never emit it after an in-band
        // adapter error, because clients may otherwise treat a failed stream as complete.
        if (!failed && !controller.signal.aborted && !reply.raw.destroyed) reply.raw.write(formatOpenAISseData("[DONE]"));
      } catch (error) {
        if (!controller.signal.aborted) {
          failed = true;
          write({ error: { message: error instanceof Error ? error.message : "Adapter error", type: "server_error" } });
        }
      } finally {
        if (!reply.raw.destroyed) reply.raw.end();
        // 流式请求也要计入用量：以前这里直接 return，统计面板里只剩非流式
        logUsage(request, id, parsed.model, usageEvents, started, failed ? "error" : "ok");
      }
      return;
    }
    const events: GatewayEvent[] = [];
    for await (const event of adapter.generate({ ...parsed, requestId: id }, controller.signal)) { events.push(event); if (event.type === "error") throw new GatewayError(event.message, 502, event.code ?? "dsh_runtime_error"); }
    logUsage(request, id, parsed.model, events, started, "ok");
    return openAIMessage(events, parsed.model, id);
  });
}
