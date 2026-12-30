import type { FastifyReply, FastifyRequest } from "fastify";
import type { ModelDescriptor } from "@dsh-gateway/shared";
export interface RelayAccount {
    username: string;
    balance?: number;
    apiKey?: string;
    prefix?: string;
}
export interface RelayResult<T = any> {
    status: number;
    data: T;
}
/**
 * 线上小K中转站客户端（Supabase Edge Function `ai-auth` 的公开合同）。
 *
 * 与本机 DSH Adapter 不同，这里转发的是已经是 OpenAI 兼容的远端服务，
 * 因此对话请求采用字节级透传（含 SSE 流、工具调用、用量），不做事件重映射，
 * 避免流式/工具字段在内部 GatewayEvent 模型里丢失。
 */
export declare class RemoteRelay {
    readonly baseUrl: string;
    apiKey: string;
    username: string;
    constructor(baseUrl: string, apiKey?: string, username?: string);
    get configured(): boolean;
    private authHeaders;
    private call;
    health(): Promise<RelayResult>;
    register(input: {
        username: string;
        email?: string;
        password: string;
        accept_terms?: boolean;
    }): Promise<RelayResult>;
    login(input: {
        username: string;
        password: string;
    }): Promise<RelayResult>;
    me(): Promise<RelayResult>;
    balance(): Promise<RelayResult>;
    signin(): Promise<RelayResult>;
    listModels(): Promise<ModelDescriptor[]>;
    /**
     * 把 OpenAI Chat Completions 请求原样转发到线上中转站，并把响应（含 SSE）透传回客户端。
     * 调用方必须已经在路由层判断当前处于 remote 模式。
     */
    forwardChat(request: FastifyRequest, reply: FastifyReply): Promise<void>;
}
//# sourceMappingURL=relay-client.d.ts.map