import { describe, expect, it } from "vitest";
import { formatOpenAISseData, parseOpenAI, openAIMessage, openAIChunk } from "../src/protocols/openai.js";
import { formatAnthropicSseEvent, parseAnthropic, anthropicResponse } from "../src/protocols/anthropic.js";
describe("OpenAI-compatible mapping", () => {
  it("rejects unsupported OpenAI parameters rather than silently ignoring them", () => {
    expect(() => parseOpenAI({ model: "p/m", messages: [{ role: "user", content: "hi" }], top_p: 0.5 })).toThrow(/top_p is not supported/);
    expect(() => parseOpenAI({ model: "p/m", messages: [{ role: "user", content: "hi" }], response_format: { type: "json_object" } })).toThrow(/response_format is not supported/);
  });
  it("parses a request with function tools", () => {
    expect(parseOpenAI({ model: "p/m", messages: [{ role: "user", content: "hello" }], tools: [{ type: "function", function: { name: "lookup", parameters: { type: "object" } } }] })).toMatchObject({ model: "p/m", tools: [{ name: "lookup" }] });
  });
  it("assembles text, reasoning, tool calls and usage", () => {
    const result = openAIMessage([
      { type: "text_delta", index: 0, text: "hello" },
      { type: "reasoning_delta", index: 1, text: "thinking" },
      { type: "tool_call_start", index: 2, id: "call-1", name: "lookup" },
      { type: "tool_call_delta", index: 2, argumentsDelta: "{\"q\":\"x\"}" },
      { type: "usage", inputTokens: 3, outputTokens: 4, totalTokens: 7 },
      { type: "finish", reason: "tool_calls" },
    ], "p/m", "id");
    expect(result.choices[0]?.message).toMatchObject({ content: "hello", reasoning_content: "thinking", tool_calls: [{ id: "call-1" }] });
    expect(result.usage).toMatchObject({ prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 });
  });
  it("maps streaming content and terminal chunks", () => {
    expect(openAIChunk({ type: "text_delta", text: "hi" }, "id", "p/m")?.choices[0]?.delta.content).toBe("hi");
    expect(openAIChunk({ type: "finish", reason: "length" }, "id", "p/m")?.choices[0]?.finish_reason).toBe("length");
  });
  it("writes the literal OpenAI DONE sentinel, not a quoted JSON string", () => {
    expect(formatOpenAISseData("[DONE]")).toBe("data: [DONE]\n\n");
  });
});
describe("Anthropic-compatible mapping", () => {
  it("preserves plain string user content instead of turning it into an empty message", () => {
    const request = parseAnthropic({ model: "p/m", max_tokens: 64, messages: [{ role: "user", content: "hello from a plain string" }] });
    expect(request.messages).toEqual([{ role: "user", content: "hello from a plain string" }]);
  });
  it("rejects unsupported tool choice and image content explicitly", () => {
    expect(() => parseAnthropic({ model: "p/m", max_tokens: 64, tool_choice: { type: "tool", name: "x" }, messages: [{ role: "user", content: "hi" }] })).toThrow(/tool_choice=auto/);
    expect(() => parseAnthropic({ model: "p/m", max_tokens: 64, messages: [{ role: "user", content: [{ type: "image", source: { type: "url", url: "https://example.com/a.png" } }] }] })).toThrow(/Image input is not supported/);
  });
  it("parses system content, tool-use history and tool results", () => {
    const result = parseAnthropic({ model: "p/m", max_tokens: 100, system: [{ type: "text", text: "be concise" }], messages: [
      { role: "assistant", content: [{ type: "tool_use", id: "call-1", name: "lookup", input: { q: "x" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call-1", content: "found" }] },
    ], tools: [{ name: "lookup", input_schema: { type: "object" } }] });
    expect(result).toMatchObject({ system: "be concise", messages: [
      { role: "assistant", toolCalls: [{ id: "call-1", name: "lookup", arguments: "{\"q\":\"x\"}" }] },
      { role: "tool", toolCallId: "call-1", content: "found" },
    ] });
  });
  it("does not fabricate token usage when DSH did not emit usage", () => {
    const result = anthropicResponse([{ type: "text_delta", text: "hi" }, { type: "finish", reason: "stop" }], "p/m", "msg");
    expect(result).not.toHaveProperty("usage");
  });
  it("assembles ordered text, thinking, tool-use blocks and usage", () => {
    const result = anthropicResponse([
      { type: "text_delta", index: 0, text: "hello" },
      { type: "reasoning_delta", index: 1, text: "think" },
      { type: "tool_call_start", index: 2, id: "call-1", name: "lookup" },
      { type: "tool_call_delta", index: 2, argumentsDelta: "{\"q\":\"x\"}" },
      { type: "usage", inputTokens: 2, outputTokens: 3 },
      { type: "finish", reason: "tool_calls" },
    ], "p/m", "msg");
    expect(result).toMatchObject({ content: [{ type: "text", text: "hello" }, { type: "thinking", thinking: "think" }, { type: "tool_use", id: "call-1" }], stop_reason: "tool_use", usage: { input_tokens: 2, output_tokens: 3 } });
  });
  it("formats Anthropic SSE frames with the required event/data separators", () => {
    expect(formatAnthropicSseEvent("message_stop", { type: "message_stop" })).toBe("event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n");
  });
});
