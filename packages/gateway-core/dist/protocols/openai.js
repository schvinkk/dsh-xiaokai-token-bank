import { GatewayError } from "../errors.js";
function textContent(value) {
    if (typeof value === "string" || value === null)
        return value;
    if (!Array.isArray(value))
        throw new GatewayError("Message content must be text or an array of text parts.", 400, "invalid_request_error");
    const parts = [];
    for (const part of value) {
        if (part?.type === "text" && typeof part.text === "string")
            parts.push(part.text);
        else if (part?.type === "image_url")
            throw new GatewayError("Image input is not supported yet; DSH image attachment bridging is not implemented.", 400, "unsupported_content_type");
        else
            throw new GatewayError("Unsupported OpenAI message content block: " + String(part?.type ?? "unknown"), 400, "unsupported_content_type");
    }
    return parts.join("");
}
function mapReasoningEffort(value) {
    const v = String(value ?? "").trim().toLowerCase();
    const map = { minimal: "off", low: "low", medium: "high", high: "high", xhigh: "max", max: "max", off: "off" };
    return map[v] ?? v;
}
export function parseOpenAI(body) {
    if (!body || typeof body.model !== "string" || !body.model.trim() || !body.model.includes("/") || !Array.isArray(body.messages) || body.messages.length === 0) {
        throw new GatewayError("A provider-qualified model ID and at least one message are required.", 400, "invalid_request_error");
    }
    if (body.stream !== undefined && typeof body.stream !== "boolean")
        throw new GatewayError("stream must be a boolean.", 400, "invalid_request_error");
    if (body.response_format !== undefined)
        throw new GatewayError("response_format is not supported yet.", 400, "unsupported_parameter");
    if (body.top_p !== undefined && body.top_p !== 1)
        throw new GatewayError("top_p is not supported by the current DSH LLM call contract.", 400, "unsupported_parameter");
    if (body.tool_choice !== undefined && body.tool_choice !== "auto" && body.tool_choice !== "none")
        throw new GatewayError("Only tool_choice=auto or none is supported.", 400, "unsupported_parameter");
    if (body.tools !== undefined && !Array.isArray(body.tools))
        throw new GatewayError("tools must be an array.", 400, "invalid_request_error");
    if (body.stream_options !== undefined && (!body.stream_options || typeof body.stream_options !== "object" || Array.isArray(body.stream_options) || (body.stream_options.include_usage !== undefined && typeof body.stream_options.include_usage !== "boolean"))) {
        throw new GatewayError("stream_options must be an object with a boolean include_usage field.", 400, "invalid_request_error");
    }
    const messages = body.messages.map((message) => {
        if (!message || !["system", "developer", "user", "assistant", "tool"].includes(message.role))
            throw new GatewayError("Each message must use system, developer, user, assistant, or tool role.", 400, "invalid_request_error");
        if (message.tool_calls !== undefined && message.role !== "assistant")
            throw new GatewayError("tool_calls are valid only on assistant messages.", 400, "invalid_request_error");
        if (message.tool_calls !== undefined && !Array.isArray(message.tool_calls))
            throw new GatewayError("tool_calls must be an array.", 400, "invalid_request_error");
        const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls.map((call) => {
            if (call?.type !== "function" || typeof call.function?.name !== "string" || !call.function.name || typeof call.id !== "string" || !call.id) {
                throw new GatewayError("Each assistant tool call needs an id and function name.", 400, "invalid_request_error");
            }
            if (call.function.arguments !== undefined && typeof call.function.arguments !== "string")
                throw new GatewayError("Function tool arguments must be a JSON string.", 400, "invalid_request_error");
            return { id: call.id, name: call.function.name, arguments: call.function.arguments ?? "{}" };
        }) : undefined;
        const contentValue = message.content === undefined && toolCalls?.length ? null : message.content;
        const content = textContent(contentValue);
        if (message.role === "tool" && (typeof message.tool_call_id !== "string" || !message.tool_call_id)) {
            throw new GatewayError("Tool result messages require tool_call_id.", 400, "invalid_request_error");
        }
        return { role: message.role, content, ...(message.name ? { name: String(message.name) } : {}), ...(message.tool_call_id ? { toolCallId: String(message.tool_call_id) } : {}), ...(toolCalls?.length ? { toolCalls } : {}), ...(typeof message.reasoning_content === "string" && message.reasoning_content ? { reasoning_content: message.reasoning_content } : {}) };
    });
    const rawTools = body.tool_choice === "none" ? [] : body.tools;
    const tools = Array.isArray(rawTools) ? rawTools.map((tool) => {
        if (tool?.type !== "function" || typeof tool.function?.name !== "string" || !tool.function.name)
            throw new GatewayError("Each tool must use the OpenAI function tool shape with a name.", 400, "invalid_request_error");
        const parameters = tool.function.parameters;
        if (parameters !== undefined && (!parameters || typeof parameters !== "object" || Array.isArray(parameters)))
            throw new GatewayError("Function parameters must be a JSON schema object.", 400, "invalid_request_error");
        return { name: tool.function.name, ...(tool.function.description ? { description: String(tool.function.description) } : {}), inputSchema: parameters ?? { type: "object" } };
    }) : undefined;
    const maxTokens = body.max_completion_tokens ?? body.max_tokens;
    if (maxTokens !== undefined && (!Number.isSafeInteger(maxTokens) || maxTokens < 1))
        throw new GatewayError("max_tokens must be a positive integer.", 400, "invalid_request_error");
    if (body.temperature !== undefined && (typeof body.temperature !== "number" || !Number.isFinite(body.temperature) || body.temperature < 0 || body.temperature > 2)) {
        throw new GatewayError("temperature must be a finite number between 0 and 2.", 400, "invalid_request_error");
    }
    if (body.stop !== undefined && !(typeof body.stop === "string" || (Array.isArray(body.stop) && body.stop.every((item) => typeof item === "string")))) {
        throw new GatewayError("stop must be a string or an array of strings.", 400, "invalid_request_error");
    }
    const stop = body.stop === undefined ? undefined : Array.isArray(body.stop) ? body.stop : [body.stop];
    return { model: body.model, messages, ...(tools?.length ? { tools } : {}), ...(body.temperature !== undefined ? { temperature: body.temperature } : {}), ...(body.reasoning_effort ? { reasoningEffort: mapReasoningEffort(String(body.reasoning_effort)) } : {}), ...(maxTokens !== undefined ? { maxTokens } : {}), ...(stop ? { stop } : {}) };
}
function finishReason(reason) { return reason === "length" ? "length" : reason === "tool_calls" ? "tool_calls" : "stop"; }
export function formatOpenAISseData(value) { return "data: " + (typeof value === "string" ? value : JSON.stringify(value)) + "\n\n"; }
export function openAIMessage(events, model, id) {
    const content = new Map(), reasoning = new Map();
    const toolCalls = new Map();
    let finish = "stop", usage;
    for (const event of events) {
        if (event.type === "text_delta")
            content.set(event.index ?? 0, (content.get(event.index ?? 0) ?? "") + event.text);
        else if (event.type === "reasoning_delta")
            reasoning.set(event.index ?? 0, (reasoning.get(event.index ?? 0) ?? "") + event.text);
        else if (event.type === "tool_call_start")
            toolCalls.set(event.index, { id: event.id, name: event.name, arguments: "" });
        else if (event.type === "tool_call_delta") {
            const call = toolCalls.get(event.index);
            if (call)
                call.arguments += event.argumentsDelta;
        }
        else if (event.type === "finish")
            finish = event.reason;
        else if (event.type === "usage")
            usage = { prompt_tokens: event.inputTokens ?? 0, completion_tokens: event.outputTokens ?? 0, total_tokens: event.totalTokens ?? ((event.inputTokens ?? 0) + (event.outputTokens ?? 0)), ...(event.cacheReadTokens !== undefined ? { prompt_tokens_details: { cached_tokens: event.cacheReadTokens } } : {}) };
        else if (event.type === "error")
            throw new GatewayError(event.message, 502, event.code ?? "dsh_runtime_error");
    }
    const messageText = [...content.entries()].sort((a, b) => a[0] - b[0]).map(entry => entry[1]).join("");
    const reasoningText = [...reasoning.entries()].sort((a, b) => a[0] - b[0]).map(entry => entry[1]).join("");
    const calls = [...toolCalls.values()].map(call => ({ id: call.id, type: "function", function: { name: call.name, arguments: call.arguments || "{}" } }));
    return { id, object: "chat.completion", created: Math.floor(Date.now() / 1000), model, choices: [{ index: 0, message: { role: "assistant", content: messageText || null, ...(reasoningText ? { reasoning_content: reasoningText } : {}), ...(calls.length ? { tool_calls: calls } : {}) }, finish_reason: calls.length ? "tool_calls" : finishReason(finish) }], ...(usage ? { usage } : {}) };
}
export function openAIChunk(event, id, model) {
    const base = { id, object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model };
    if (event.type === "text_delta")
        return { ...base, choices: [{ index: 0, delta: { content: event.text }, finish_reason: null }] };
    if (event.type === "reasoning_delta")
        return { ...base, choices: [{ index: 0, delta: { reasoning_content: event.text }, finish_reason: null }] };
    if (event.type === "tool_call_start")
        return { ...base, choices: [{ index: 0, delta: { tool_calls: [{ index: event.index, id: event.id, type: "function", function: { name: event.name, arguments: "" } }] }, finish_reason: null }] };
    if (event.type === "tool_call_delta")
        return { ...base, choices: [{ index: 0, delta: { tool_calls: [{ index: event.index, function: { arguments: event.argumentsDelta } }] }, finish_reason: null }] };
    if (event.type === "finish")
        return { ...base, choices: [{ index: 0, delta: {}, finish_reason: finishReason(event.reason) }] };
    if (event.type === "usage")
        return { ...base, choices: [], usage: { prompt_tokens: event.inputTokens ?? 0, completion_tokens: event.outputTokens ?? 0, total_tokens: event.totalTokens ?? ((event.inputTokens ?? 0) + (event.outputTokens ?? 0)) } };
    return null;
}
//# sourceMappingURL=openai.js.map