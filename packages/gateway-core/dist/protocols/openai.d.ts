import type { CanonicalRequest, GatewayEvent } from "@dsh-gateway/shared";
export declare function parseOpenAI(body: any): CanonicalRequest;
export declare function formatOpenAISseData(value: unknown): string;
export declare function openAIMessage(events: GatewayEvent[], model: string, id: string): {
    usage?: any;
    id: string;
    object: string;
    created: number;
    model: string;
    choices: {
        index: number;
        message: {
            tool_calls?: {
                id: string;
                type: string;
                function: {
                    name: string;
                    arguments: string;
                };
            }[];
            reasoning_content?: string;
            role: string;
            content: string | null;
        };
        finish_reason: string;
    }[];
};
export declare function openAIChunk(event: GatewayEvent, id: string, model: string): {
    choices: {
        index: number;
        delta: {
            content: string;
        };
        finish_reason: null;
    }[];
    id: string;
    object: string;
    created: number;
    model: string;
} | {
    choices: {
        index: number;
        delta: {
            reasoning_content: string;
        };
        finish_reason: null;
    }[];
    id: string;
    object: string;
    created: number;
    model: string;
} | {
    choices: {
        index: number;
        delta: {
            tool_calls: {
                index: number;
                id: string;
                type: string;
                function: {
                    name: string;
                    arguments: string;
                };
            }[];
        };
        finish_reason: null;
    }[];
    id: string;
    object: string;
    created: number;
    model: string;
} | {
    choices: {
        index: number;
        delta: {
            tool_calls: {
                index: number;
                function: {
                    arguments: string;
                };
            }[];
        };
        finish_reason: null;
    }[];
    id: string;
    object: string;
    created: number;
    model: string;
} | {
    choices: {
        index: number;
        delta: {};
        finish_reason: string;
    }[];
    id: string;
    object: string;
    created: number;
    model: string;
} | {
    choices: never[];
    usage: {
        prompt_tokens: number;
        completion_tokens: number;
        total_tokens: number;
    };
    id: string;
    object: string;
    created: number;
    model: string;
} | null;
//# sourceMappingURL=openai.d.ts.map