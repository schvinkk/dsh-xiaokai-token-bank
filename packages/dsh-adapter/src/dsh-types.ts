import { randomUUID } from "node:crypto";
import type { CanonicalRequest, GatewayEvent, Message, ModelDescriptor, TextPart } from "@dsh-gateway/shared";
export interface DshProvider { id: string; name: string }
export interface DshModel { provider: string; id: string; name: string; description?: string; inputModalities?: readonly string[] }
export interface DshRuntime { listProviders(): readonly DshProvider[]; listModels(provider: string): Promise<readonly DshModel[]>; stream(options: Record<string, unknown>): AsyncIterable<unknown> }
export interface DshPluginContext { llm: DshRuntime; effect(callback: () => void | (() => void | Promise<void>), name?: string): void; logger?: { info(message: string): void; warn(message: string): void; error(message: string): void } }
export interface AdapterOptions { host?: string; port?: number; token: string; manualModels?: Array<{ provider: string; id: string; displayName?: string }> }
interface ToolState { id: string; name: string; arguments: string; started: boolean }
interface BlockState { type?: string; text: string; closed: boolean }
export interface DshEventState { toolCalls: Map<number, ToolState>; blocks: Map<number, BlockState> }
export function createDshEventState(): DshEventState { return { toolCalls: new Map(), blocks: new Map() }; }
export function discoverModels(providers: readonly DshProvider[], modelsByProvider: ReadonlyMap<string, readonly DshModel[]>, manual: AdapterOptions["manualModels"] = []): ModelDescriptor[] {
  const found: ModelDescriptor[] = [];
  for (const provider of providers) for (const model of modelsByProvider.get(provider.id) ?? []) {
    const id = provider.id + "/" + model.id;
    if (found.some(entry => entry.id === id)) continue;
    found.push({ id, provider: provider.id, displayName: model.name || model.id, ...(model.description ? { description: model.description } : {}), ...(model.inputModalities ? { inputModalities: [...model.inputModalities] } : {}), capabilities: { streaming: true, ...(model.inputModalities ? { vision: model.inputModalities.includes("image") } : {}) }, source: "discovered" });
  }
  for (const model of manual ?? []) {
    const id = model.provider + "/" + model.id;
    if (!found.some(entry => entry.id === id)) found.push({ id, provider: model.provider, displayName: model.displayName ?? model.id, source: "manual" });
  }
  return found;
}
export const sanitizeDshMessage = (value: unknown): string => String(value ?? "DSH model call failed").replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [redacted]").replace(/(api[_-]?key|token|authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]");
function emitBlockText(raw: any, state: DshEventState, type: "text" | "reasoning"): GatewayEvent[] {
  const index = Number(raw.index ?? 0), text = String(raw.text ?? "");
  const prior = state.blocks.get(index) ?? { type, text: "", closed: false };
  prior.type = type;
  let delta = text;
  if (prior.text && text.startsWith(prior.text)) delta = text.slice(prior.text.length);
  else if (prior.text === text) delta = "";
  prior.text = text.startsWith(prior.text) ? text : prior.text + text;
  state.blocks.set(index, prior);
  return delta ? [{ type: type === "text" ? "text_delta" : "reasoning_delta", index, text: delta }] : [];
}
function emitTool(raw: any, state: DshEventState): GatewayEvent[] {
  const index = Number(raw.index ?? 0);
  const prior = state.toolCalls.get(index) ?? { id: String(raw.id ?? "call_" + index), name: "", arguments: "", started: false };
  if (raw.id) prior.id = String(raw.id);
  if (raw.name) prior.name = String(raw.name);
  const out: GatewayEvent[] = [];
  if (!prior.started && prior.name) {
    out.push({ type: "tool_call_start", index, id: prior.id, name: prior.name });
    prior.started = true;
    if (prior.arguments) out.push({ type: "tool_call_delta", index, argumentsDelta: prior.arguments });
  }
  const delta = String(raw.argumentsDelta ?? "");
  if (delta) { prior.arguments += delta; if (prior.started) out.push({ type: "tool_call_delta", index, argumentsDelta: delta }); }
  state.toolCalls.set(index, prior);
  return out;
}
export function normalizeDshEvent(raw: any, state: DshEventState = createDshEventState()): GatewayEvent[] {
  if (!raw || typeof raw !== "object") return [];
  const type = raw.type ?? raw.kind;
  if (type === "text-delta" || type === "text_delta") return emitBlockText({ index: raw.index, text: raw.text ?? raw.delta ?? "" }, state, "text");
  if (type === "reasoning-delta" || type === "reasoning_delta") return emitBlockText({ index: raw.index, text: raw.text ?? raw.delta ?? "" }, state, "reasoning");
  if (type === "tool-call-delta" || type === "tool_call_delta") return emitTool(raw, state);
  if (type === "block-start") { const index = Number(raw.index ?? 0); state.blocks.set(index, { type: String(raw.blockType ?? ""), text: "", closed: false }); return []; }
  if (type === "block-end") {
    const index = Number(raw.index ?? 0), block = raw.block ?? {};
    if (block.type === "tool-call") {
      const out = emitTool({ index, id: block.id, name: block.name, argumentsDelta: "" }, state);
      const prior = state.toolCalls.get(index), complete = String(block.arguments ?? "");
      if (prior && complete && complete !== prior.arguments) {
        const suffix = complete.startsWith(prior.arguments) ? complete.slice(prior.arguments.length) : complete;
        if (suffix && prior.started) out.push({ type: "tool_call_delta", index, argumentsDelta: suffix });
        prior.arguments = complete;
      }
      return out;
    }
    if (block.type === "text" || block.type === "reasoning") {
      const out = emitBlockText({ index, text: String(block.text ?? "") }, state, block.type);
      const prior = state.blocks.get(index); if (prior) prior.closed = true;
      return out;
    }
    const prior = state.blocks.get(index); if (prior) prior.closed = true;
    return [];
  }
  if (type === "usage") {
    const usage = raw.usage ?? raw;
    return [{ type: "usage", ...(usage.inputTokens !== undefined ? { inputTokens: usage.inputTokens } : {}), ...(usage.outputTokens !== undefined ? { outputTokens: usage.outputTokens } : {}), ...(usage.totalTokens !== undefined ? { totalTokens: usage.totalTokens } : {}), ...(usage.cacheReadTokens !== undefined ? { cacheReadTokens: usage.cacheReadTokens } : {}), ...(usage.cacheWriteTokens !== undefined ? { cacheWriteTokens: usage.cacheWriteTokens } : {}), ...(usage.reasoningTokens !== undefined ? { reasoningTokens: usage.reasoningTokens } : {}) }];
  }
  if (type === "finish") {
    const reason = raw.reason?.kind ?? raw.reason;
    if (reason === "error" || reason === "aborted") {
      const failure = raw.reason?.failure ?? {};
      return [{ type: "error", message: sanitizeDshMessage(failure.message), ...(failure.code ? { code: String(failure.code) } : {}) }, { type: "finish", reason: "error" }];
    }
    return [{ type: "finish", reason: reason === "max-tokens" || reason === "length" ? "length" : reason === "tool-calls" || reason === "tool_calls" ? "tool_calls" : "stop" }];
  }
  if (type === "error") return [{ type: "error", message: sanitizeDshMessage(raw.message), ...(raw.code ? { code: String(raw.code) } : {}) }, { type: "finish", reason: "error" }];
  return [];
}
function textParts(content: Message["content"]): TextPart[] {
  if (typeof content === "string") return content ? [{ type: "text", text: content }] : [];
  return content?.filter((part): part is TextPart => part.type === "text") ?? [];
}
function toDshMessage(message: Message, provider: string, model: string): Record<string, unknown> {
  const content = textParts(message.content).map(part => ({ type: "text", text: part.text }));
  if (message.role === "user") return { role: "user", content };
  if (message.role === "system") return { id: randomUUID(), role: "system", source: { kind: "system-prompt" }, content };
  if (message.role === "developer") return { id: randomUUID(), role: "developer", source: { kind: "user" }, content };
  if (message.role === "assistant") {
    const blocks: Record<string, unknown>[] = [];
    // Thinking-mode providers (e.g. DeepSeek) require the exact reasoning content
    // to be passed back on assistant messages during tool-result round trips.
    const reasoning = (message as any).reasoning_content ?? (message as any).reasoning ?? (message as any).thinking;
    if (typeof reasoning === "string" && reasoning) blocks.push({ type: "reasoning", text: reasoning });
    else for (const part of content) blocks.push(part);
    for (const call of message.toolCalls ?? []) blocks.push({ type: "tool-call", id: call.id, name: call.name, arguments: call.arguments });
    return { id: randomUUID(), role: "assistant", source: { kind: "model", provider, model }, content: blocks };
  }
  return { id: randomUUID(), role: "tool", source: { kind: "tool", callId: message.toolCallId ?? "missing-tool-call-id" }, toolCallId: message.toolCallId ?? "missing-tool-call-id", content, ...(message.isError ? { isError: true } : {}) };
}
export function toDshOptions(request: CanonicalRequest & { signal?: AbortSignal }): Record<string, unknown> {
  const slash = request.model.indexOf("/");
  if (slash < 1 || slash === request.model.length - 1) throw new Error("Model ID must use the exact provider/model value returned by GET /v1/models.");
  const provider = request.model.slice(0, slash), model = request.model.slice(slash + 1);
  return { provider, model, messages: request.messages.map(message => toDshMessage(message, provider, model)), ...(request.system ? { system: request.system } : {}), ...(request.tools ? { tools: request.tools.map(tool => ({ name: tool.name, description: tool.description ?? "", parameters: tool.inputSchema })) } : {}), ...(request.temperature !== undefined ? { temperature: request.temperature } : {}), ...(request.reasoningEffort ? { reasoningEffort: request.reasoningEffort } : {}), ...(request.maxTokens !== undefined ? { maxTokens: request.maxTokens } : {}), ...(request.stop ? { stop: request.stop } : {}), ...(request.signal ? { signal: request.signal } : {}) };
}
