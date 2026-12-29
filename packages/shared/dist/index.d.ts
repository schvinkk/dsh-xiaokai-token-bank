export type Role = "system" | "developer" | "user" | "assistant" | "tool";
export interface TextPart {
    type: "text";
    text: string;
}
export interface ToolCall {
    id: string;
    name: string;
    arguments: string;
}
export interface Message {
    role: Role;
    content: string | TextPart[] | null;
    name?: string;
    toolCallId?: string;
    toolCalls?: ToolCall[];
    isError?: boolean;
    reasoning_content?: string;
}
export interface ToolDefinition {
    name: string;
    description?: string;
    inputSchema: Record<string, unknown>;
}
export interface ModelDescriptor {
    id: string;
    provider: string;
    displayName?: string;
    description?: string;
    inputModalities?: string[];
    capabilities?: {
        streaming?: boolean;
        tools?: boolean;
        vision?: boolean;
    };
    source: "discovered" | "manual";
}
export interface CanonicalRequest {
    model: string;
    messages: Message[];
    system?: string;
    tools?: ToolDefinition[];
    temperature?: number;
    reasoningEffort?: string;
    maxTokens?: number;
    stop?: string[];
}
export type GatewayEvent = {
    type: "text_delta";
    index?: number;
    text: string;
} | {
    type: "reasoning_delta";
    index?: number;
    text: string;
} | {
    type: "tool_call_start";
    index: number;
    id: string;
    name: string;
} | {
    type: "tool_call_delta";
    index: number;
    argumentsDelta: string;
} | {
    type: "usage";
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    reasoningTokens?: number;
} | {
    type: "finish";
    reason: "stop" | "length" | "tool_calls" | "error";
} | {
    type: "error";
    message: string;
    code?: string;
};
export interface AdapterGenerateRequest extends CanonicalRequest {
    requestId: string;
}
export interface AdapterHealth {
    status: "connected" | "disconnected";
    dshVersion?: string;
    providers?: number;
    models?: number;
}
export interface AdapterClient {
    listModels(): Promise<ModelDescriptor[]>;
    generate(request: AdapterGenerateRequest, signal?: AbortSignal): AsyncIterable<GatewayEvent>;
    health(): Promise<AdapterHealth>;
}
export declare class GatewayError extends Error {
    readonly statusCode: number;
    readonly code: string;
    constructor(message: string, statusCode?: number, code?: string);
}
export declare function toText(content: Message["content"]): string;
//# sourceMappingURL=index.d.ts.map