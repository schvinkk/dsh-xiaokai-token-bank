import { GatewayError } from "../errors.js";
function textBlocks(content) {
    if (typeof content === "string")
        return content;
    if (!Array.isArray(content))
        throw new GatewayError("Anthropic content must be a string or content-block array.", 400, "invalid_request_error");
    const texts = [];
    for (const block of content) {
        if (block?.type === "text")
            texts.push(String(block.text ?? ""));
        else if (block?.type === "image")
            throw new GatewayError("Image input is not supported yet; DSH image attachment bridging is not implemented.", 400, "unsupported_content_type");
        else if (block?.type !== "tool_use" && block?.type !== "tool_result" && block?.type !== "thinking")
            throw new GatewayError("Unsupported Anthropic content block: " + String(block?.type ?? "unknown"), 400, "unsupported_content_type");
    }
    return texts.join("");
}
export function parseAnthropic(body) {
    if (!body || typeof body.model !== "string" || !body.model.trim() || !body.model.includes("/") || !Array.isArray(body.messages) || body.messages.length === 0) {
        throw new GatewayError("A provider-qualified model ID and at least one message are required.", 400, "invalid_request_error");
    }
    if (!Number.isSafeInteger(body.max_tokens) || body.max_tokens < 1)
        throw new GatewayError("max_tokens must be a positive integer.", 400, "invalid_request_error");
    if (body.stream !== undefined && typeof body.stream !== "boolean")
        throw new GatewayError("stream must be a boolean.", 400, "invalid_request_error");
    // Map Anthropic thinking controls to DSH reasoning effort.
    let anthropicEffort;
    if (body.thinking && typeof body.thinking === "object") {
        if (body.thinking.type === "disabled")
            anthropicEffort = "off";
        else {
            const b = Number(body.thinking.budget_tokens ?? 0);
            anthropicEffort = b >= 8192 ? "max" : b >= 1024 ? "high" : "low";
        }
    }
    if (body.top_k !== undefined)
        throw new GatewayError("Anthropic top_k is not supported by the current DSH LLM call contract.", 400, "unsupported_parameter");
    if (body.tool_choice !== undefined && (!body.tool_choice || typeof body.tool_choice !== "object" || body.tool_choice.type !== "auto")) {
        throw new GatewayError("Only Anthropic tool_choice=auto is supported by the current DSH call contract.", 400, "unsupported_parameter");
    }
    if (body.tools !== undefined && !Array.isArray(body.tools))
        throw new GatewayError("tools must be an array.", 400, "invalid_request_error");
    if (body.temperature !== undefined && (typeof body.temperature !== "number" || !Number.isFinite(body.temperature) || body.temperature < 0 || body.temperature > 1)) {
        throw new GatewayError("Anthropic temperature must be a finite number between 0 and 1.", 400, "invalid_request_error");
    }
    if (body.stop_sequences !== undefined && (!Array.isArray(body.stop_sequences) || !body.stop_sequences.every((item) => typeof item === "string"))) {
        throw new GatewayError("stop_sequences must be an array of strings.", 400, "invalid_request_error");
    }
    const system = body.system === undefined ? undefined : textBlocks(body.system);
    const messages = body.messages.flatMap((message) => {
        if (!message || (message.role !== "user" && message.role !== "assistant"))
            throw new GatewayError("Anthropic messages must use user or assistant roles.", 400, "invalid_request_error");
        if (message.content === undefined || message.content === null)
            throw new GatewayError("Every Anthropic message requires content.", 400, "invalid_request_error");
        const blocks = Array.isArray(message.content) ? message.content : typeof message.content === "string" ? [{ type: "text", text: message.content }] : [];
        if (message.role === "assistant") {
            if (blocks.some((block) => block.type === "tool_result"))
                throw new GatewayError("tool_result blocks are valid only in user messages.", 400, "invalid_request_error");
            const calls = blocks.filter((block) => block.type === "tool_use").map((block) => {
                if (typeof block.id !== "string" || !block.id || typeof block.name !== "string" || !block.name)
                    throw new GatewayError("Each tool_use block requires an id and name.", 400, "invalid_request_error");
                if (block.input !== undefined && (!block.input || typeof block.input !== "object" || Array.isArray(block.input)))
                    throw new GatewayError("tool_use input must be a JSON object.", 400, "invalid_request_error");
                return { id: block.id, name: block.name, arguments: JSON.stringify(block.input ?? {}) };
            });
            const thinking = blocks.filter((b) => b.type === "thinking").map((b) => String(b.thinking ?? "")).join("");
            return [{ role: "assistant", content: textBlocks(blocks), ...(thinking ? { reasoning_content: thinking } : {}), ...(calls.length ? { toolCalls: calls } : {}) }];
        }
        if (blocks.some((block) => block.type === "tool_use"))
            throw new GatewayError("tool_use blocks are valid only in assistant messages.", 400, "invalid_request_error");
        const result = [], visibleText = textBlocks(blocks);
        if (visibleText || !blocks.some((block) => block.type === "tool_result"))
            result.push({ role: "user", content: visibleText });
        for (const block of blocks.filter((part) => part.type === "tool_result")) {
            if (typeof block.tool_use_id !== "string" || !block.tool_use_id)
                throw new GatewayError("Each tool_result block requires tool_use_id.", 400, "invalid_request_error");
            result.push({ role: "tool", toolCallId: block.tool_use_id, content: textBlocks(block.content), ...(block.is_error ? { isError: true } : {}) });
        }
        return result;
    });
    const tools = Array.isArray(body.tools) ? body.tools.map((tool) => {
        if (typeof tool?.name !== "string" || !tool.name)
            throw new GatewayError("Each Anthropic tool requires a name.", 400, "invalid_request_error");
        const schema = tool.input_schema;
        if (schema !== undefined && (!schema || typeof schema !== "object" || Array.isArray(schema)))
            throw new GatewayError("Anthropic input_schema must be a JSON schema object.", 400, "invalid_request_error");
        return { name: tool.name, ...(tool.description ? { description: String(tool.description) } : {}), inputSchema: schema ?? { type: "object" } };
    }) : undefined;
    return { model: body.model, messages, ...(system ? { system } : {}), ...(tools?.length ? { tools } : {}), ...(body.temperature !== undefined ? { temperature: body.temperature } : {}), ...(anthropicEffort ? { reasoningEffort: anthropicEffort } : {}), maxTokens: body.max_tokens, ...(body.stop_sequences ? { stop: body.stop_sequences } : {}) };
}
function stopReason(reason, hasTools) { return hasTools || reason === "tool_calls" ? "tool_use" : reason === "length" ? "max_tokens" : "end_turn"; }
export function formatAnthropicSseEvent(event, data) { return "event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n"; }
export function anthropicResponse(events, model, id) {
    const blocks = new Map();
    let finish = "stop", inputTokens = 0, outputTokens = 0, hasUsage = false;
    for (const event of events) {
        if (event.type === "text_delta") {
            const index = event.index ?? 0, block = blocks.get(index) ?? { type: "text", text: "" };
            block.text = (block.text ?? "") + event.text;
            blocks.set(index, block);
        }
        else if (event.type === "reasoning_delta") {
            const index = event.index ?? 0, block = blocks.get(index) ?? { type: "thinking", text: "" };
            block.text = (block.text ?? "") + event.text;
            blocks.set(index, block);
        }
        else if (event.type === "tool_call_start")
            blocks.set(event.index, { type: "tool_use", id: event.id, name: event.name, inputJson: "" });
        else if (event.type === "tool_call_delta") {
            const block = blocks.get(event.index);
            if (block?.type === "tool_use")
                block.inputJson = (block.inputJson ?? "") + event.argumentsDelta;
        }
        else if (event.type === "usage") {
            hasUsage = true;
            inputTokens = event.inputTokens ?? inputTokens;
            outputTokens = event.outputTokens ?? outputTokens;
        }
        else if (event.type === "finish")
            finish = event.reason;
        else if (event.type === "error")
            throw new GatewayError(event.message, 502, event.code ?? "dsh_runtime_error");
    }
    const content = [...blocks.entries()].sort((a, b) => a[0] - b[0]).map(([, block]) => {
        if (block.type === "text")
            return { type: "text", text: block.text ?? "" };
        if (block.type === "thinking")
            return { type: "thinking", thinking: block.text ?? "" };
        let input = {};
        try {
            input = JSON.parse(block.inputJson || "{}");
        }
        catch {
            input = { _raw: block.inputJson ?? "" };
        }
        return { type: "tool_use", id: block.id, name: block.name, input };
    });
    return { id, type: "message", role: "assistant", model, content, stop_reason: stopReason(finish, content.some(block => block.type === "tool_use")), stop_sequence: null, ...(hasUsage ? { usage: { input_tokens: inputTokens, output_tokens: outputTokens } } : {}) };
}
//# sourceMappingURL=anthropic.js.map