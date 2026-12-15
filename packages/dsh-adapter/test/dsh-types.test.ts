import { describe, expect, it } from "vitest";
import { createDshEventState, discoverModels, normalizeDshEvent, toDshOptions } from "../src/dsh-types.js";
describe("current DSH LLM contract adapter", () => {
  it("discovers models and advertised modalities", () => {
    const models = discoverModels([{ id: "provider-a", name: "Provider A" }], new Map([["provider-a", [{ provider: "provider-a", id: "m1", name: "Model One", inputModalities: ["text", "image"] }]]]), [{ provider: "provider-b", id: "manual" }]);
    expect(models).toHaveLength(2);
    expect(models[0]).toMatchObject({ id: "provider-a/m1", displayName: "Model One", capabilities: { streaming: true, vision: true } });
    expect(models[1]?.source).toBe("manual");
  });
  it("preserves DSH block indexes for text and reasoning", () => {
    const state = createDshEventState();
    expect(normalizeDshEvent({ type: "text-delta", index: 2, text: "hello" }, state)).toEqual([{ type: "text_delta", index: 2, text: "hello" }]);
    expect(normalizeDshEvent({ type: "reasoning-delta", index: 3, text: "think" }, state)).toEqual([{ type: "reasoning_delta", index: 3, text: "think" }]);
  });
  it("uses block-end as a fallback when no text deltas were emitted", () => {
    expect(normalizeDshEvent({ type: "block-end", index: 4, block: { type: "text", text: "complete" } })).toEqual([{ type: "text_delta", index: 4, text: "complete" }]);
  });
  it("buffers tool arguments until the tool name is known", () => {
    const state = createDshEventState();
    expect(normalizeDshEvent({ type: "tool-call-delta", index: 1, id: "call-1", argumentsDelta: "{\"q\":" }, state)).toEqual([]);
    expect(normalizeDshEvent({ type: "tool-call-delta", index: 1, id: "call-1", name: "lookup", argumentsDelta: "\"x\"}" }, state)).toEqual([
      { type: "tool_call_start", index: 1, id: "call-1", name: "lookup" },
      { type: "tool_call_delta", index: 1, argumentsDelta: "{\"q\":" },
      { type: "tool_call_delta", index: 1, argumentsDelta: "\"x\"}" },
    ]);
  });
  it("maps real usage and current finish discriminants", () => {
    expect(normalizeDshEvent({ type: "usage", usage: { inputTokens: 4, outputTokens: 7, totalTokens: 11, cacheReadTokens: 2 } })).toEqual([{ type: "usage", inputTokens: 4, outputTokens: 7, totalTokens: 11, cacheReadTokens: 2 }]);
    expect(normalizeDshEvent({ type: "finish", reason: { kind: "max-tokens" } })).toEqual([{ type: "finish", reason: "length" }]);
  });
  it("normalizes raw runtime errors into terminal error events", () => {
    expect(normalizeDshEvent({ type: "error", message: "runtime failed" })).toEqual([{ type: "error", message: "runtime failed" }, { type: "finish", reason: "error" }]);
  });
  it("normalizes terminal failures and redacts authorization values", () => {
    expect(normalizeDshEvent({ type: "finish", reason: { kind: "error", failure: { message: "authorization: abc123", code: "UPSTREAM" } } })).toEqual([
      { type: "error", message: "authorization=[redacted]", code: "UPSTREAM" },
      { type: "finish", reason: "error" },
    ]);
  });
  it("maps canonical tool history into DSH message and tool schema shapes", () => {
    const options = toDshOptions({ model: "provider-a/model-x", messages: [
      { role: "user", content: "hello" },
      { role: "assistant", content: "checking", toolCalls: [{ id: "call-1", name: "lookup", arguments: "{\"q\":\"x\"}" }] },
      { role: "tool", toolCallId: "call-1", content: "found" },
    ], tools: [{ name: "lookup", inputSchema: { type: "object" } }] });
    expect(options).toMatchObject({ provider: "provider-a", model: "model-x", messages: [
      { role: "user", content: [{ type: "text", text: "hello" }] },
      { role: "assistant", content: [{ type: "text", text: "checking" }, { type: "tool-call", id: "call-1" }] },
      { role: "tool", toolCallId: "call-1", source: { kind: "tool", callId: "call-1" } },
    ], tools: [{ name: "lookup", parameters: { type: "object" } }] });
  });
});
