import type { CanonicalRequest, GatewayEvent } from "@dsh-gateway/shared";
export declare function parseAnthropic(body: any): CanonicalRequest;
export declare function formatAnthropicSseEvent(event: string, data: unknown): string;
export declare function anthropicResponse(events: GatewayEvent[], model: string, id: string): {
    usage?: {
        input_tokens: number;
        output_tokens: number;
    };
    id: string;
    type: string;
    role: string;
    model: string;
    content: ({
        type: string;
        text: string;
        thinking?: never;
        id?: never;
        name?: never;
        input?: never;
    } | {
        type: string;
        thinking: string;
        text?: never;
        id?: never;
        name?: never;
        input?: never;
    } | {
        type: string;
        id: string | undefined;
        name: string | undefined;
        input: unknown;
        text?: never;
        thinking?: never;
    })[];
    stop_reason: string;
    stop_sequence: null;
};
//# sourceMappingURL=anthropic.d.ts.map