import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpAdapterClient } from "../src/adapter-client.js";
const request = { requestId: "req-1", model: "provider/model", messages: [{ role: "user" as const, content: "hello" }] };
afterEach(() => vi.unstubAllGlobals());
describe("Adapter Bridge NDJSON client", () => {
  it("parses complete and chunked NDJSON events", async () => {
    const encoder = new TextEncoder();
    const response = new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('{"type":"text_delta","text":"hel"}\n{"type":"text_delta","text":"lo"}'));
        controller.enqueue(encoder.encode('\n{"type":"finish","reason":"stop"}\n'));
        controller.close();
      },
    }), { status: 200 });
    vi.stubGlobal("fetch", vi.fn(async () => response));
    const client = new HttpAdapterClient("http://127.0.0.1:8788", "a".repeat(32));
    const events = [];
    for await (const event of client.generate(request)) events.push(event);
    expect(events).toEqual([
      { type: "text_delta", text: "hel" },
      { type: "text_delta", text: "lo" },
      { type: "finish", reason: "stop" },
    ]);
  });
  it("rejects malformed NDJSON instead of silently dropping it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("not-json\n", { status: 200 })));
    const client = new HttpAdapterClient("http://127.0.0.1:8788", "a".repeat(32));
    const consume = async () => { for await (const _event of client.generate(request)) { /* consume */ } };
    await expect(consume()).rejects.toThrow(/malformed NDJSON/);
  });
});
