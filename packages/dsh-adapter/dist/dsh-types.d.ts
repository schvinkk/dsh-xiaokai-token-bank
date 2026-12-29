import type { CanonicalRequest, GatewayEvent, ModelDescriptor } from "@dsh-gateway/shared";
export interface DshProvider {
    id: string;
    name: string;
}
export interface DshModel {
    provider: string;
    id: string;
    name: string;
    description?: string;
    inputModalities?: readonly string[];
}
export interface DshRuntime {
    listProviders(): readonly DshProvider[];
    listModels(provider: string): Promise<readonly DshModel[]>;
    stream(options: Record<string, unknown>): AsyncIterable<unknown>;
}
export interface DshPluginContext {
    llm: DshRuntime;
    effect(callback: () => void | (() => void | Promise<void>), name?: string): void;
    logger?: {
        info(message: string): void;
        warn(message: string): void;
        error(message: string): void;
    };
}
export interface AdapterOptions {
    host?: string;
    port?: number;
    token: string;
    manualModels?: Array<{
        provider: string;
        id: string;
        displayName?: string;
    }>;
}
interface ToolState {
    id: string;
    name: string;
    arguments: string;
    started: boolean;
}
interface BlockState {
    type?: string;
    text: string;
    closed: boolean;
}
export interface DshEventState {
    toolCalls: Map<number, ToolState>;
    blocks: Map<number, BlockState>;
}
export declare function createDshEventState(): DshEventState;
export declare function discoverModels(providers: readonly DshProvider[], modelsByProvider: ReadonlyMap<string, readonly DshModel[]>, manual?: AdapterOptions["manualModels"]): ModelDescriptor[];
export declare const sanitizeDshMessage: (value: unknown) => string;
export declare function normalizeDshEvent(raw: any, state?: DshEventState): GatewayEvent[];
export declare function toDshOptions(request: CanonicalRequest & {
    signal?: AbortSignal;
}): Record<string, unknown>;
export {};
//# sourceMappingURL=dsh-types.d.ts.map