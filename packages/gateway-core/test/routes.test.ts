import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import type { AdapterClient, GatewayEvent } from "@dsh-gateway/shared";
import { registerOpenAIRoutes } from "../src/routes/openai.js";
import { registerAnthropicRoutes } from "../src/routes/anthropic.js";
let app: FastifyInstance | undefined;
afterEach(async () => { await app?.close(); app = undefined; });
function adapterWith(events: GatewayEvent[]): AdapterClient {
  return {
    listModels: async () => [],
    health: async () => ({ status: "connected" }),
    async *generate() { for (const event of events) yield event; },
  };
}
function throwingAdapter(): AdapterClient {
  return {
    listModels: async () => [],
    health: async () => ({ status: "connected" }),
    async *generate() { yield { type: "text_delta", text: "partial" } as const; throw new Error("upstream disconnected"); },
  };
}
describe("Gateway SSE routes", () => {
  it("emits OpenAI tool indexes contiguously and the literal DONE sentinel", async () => {
    app = Fastify();
    await registerOpenAIRoutes(app, adapterWith([
      { type: "text_delta", index: 4, text: "hello" },
      { type: "tool_call_start", index: 9, id: "call-1", name: "lookup" },
      { type: "tool_call_delta", index: 9, argumentsDelta: "{}" },
      { type: "finish", reason: "tool_calls" },
    ]), async () => []);
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    const response = await fetch(address + "/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "provider/model", messages: [{ role: "user", content: "hi" }], stream: true }),
    });
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(body).toContain('"index":0,"id":"call-1"');
    expect(body).toContain("data: [DONE]\n\n");
    expect(body).not.toContain('data: "[DONE]"');
  });
  it("does not emit the OpenAI success sentinel after an adapter error", async () => {
    app = Fastify();
    await registerOpenAIRoutes(app, adapterWith([{ type: "text_delta", text: "partial" }, { type: "error", message: "provider failed", code: "provider_error" }]), async () => []);
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    const response = await fetch(address + "/v1/chat/completions", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "provider/model", messages: [{ role: "user", content: "hi" }], stream: true }),
    });
    const body = await response.text();
    expect(body).toContain('"error":{"message":"provider failed"');
    expect(body).not.toContain("data: [DONE]");
  });
  it("does not emit the OpenAI success sentinel after a thrown upstream failure", async () => {
    app = Fastify();
    await registerOpenAIRoutes(app, throwingAdapter(), async () => []);
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    const response = await fetch(address + "/v1/chat/completions", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "provider/model", messages: [{ role: "user", content: "hi" }], stream: true }),
    });
    const body = await response.text();
    expect(body).toContain("upstream disconnected");
    expect(body).not.toContain("data: [DONE]");
  });
  it("emits Anthropic content block indexes in sequence and closes the message", async () => {
    app = Fastify();
    await registerAnthropicRoutes(app, adapterWith([
      { type: "text_delta", index: 4, text: "hello" },
      { type: "tool_call_start", index: 9, id: "call-1", name: "lookup" },
      { type: "tool_call_delta", index: 9, argumentsDelta: "{}" },
      { type: "usage", inputTokens: 5, outputTokens: 6 },
      { type: "finish", reason: "tool_calls" },
    ]));
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    const response = await fetch(address + "/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "provider/model", max_tokens: 128, messages: [{ role: "user", content: "hello" }], stream: true }),
    });
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(body).toContain('"index":0,"content_block"');
    expect(body).toContain('"index":1,"content_block"');
    expect(body).toContain('"input_tokens":5');
    expect(body).toContain("event: message_stop");
  });
  it("terminates Anthropic SSE with an error event and no successful message terminators", async () => {
    app = Fastify();
    await registerAnthropicRoutes(app, adapterWith([{ type: "text_delta", text: "partial" }, { type: "error", message: "provider failed", code: "provider_error" }]));
    const address = await app.listen({ host: "127.0.0.1", port: 0 });
    const response = await fetch(address + "/v1/messages", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "provider/model", max_tokens: 128, messages: [{ role: "user", content: "hi" }], stream: true }),
    });
    const body = await response.text();
    expect(body).toContain("event: error");
    expect(body).not.toContain("event: message_delta");
    expect(body).not.toContain("event: message_stop");
    expect(body).not.toContain("event: content_block_stop");
  });
});
