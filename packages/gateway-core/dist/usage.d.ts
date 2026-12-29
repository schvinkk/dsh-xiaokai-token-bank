export type UsageSource = "local" | "lan" | "public";
export interface UsageRecord {
    requestId: string;
    ts: number;
    source: UsageSource;
    callerId?: string | undefined;
    model: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    status: "ok" | "error";
    latencyMs: number;
}
export declare function usageFilePath(dir: string): string;
export declare function recordUsage(dir: string, rec: UsageRecord): void;
export interface UsageSummary {
    totalRequests: number;
    totalTokens: number;
    promptTokens: number;
    completionTokens: number;
    bySource: Record<string, {
        requests: number;
        tokens: number;
    }>;
    byModel: Record<string, {
        requests: number;
        tokens: number;
    }>;
    byCaller: Record<string, {
        requests: number;
        tokens: number;
    }>;
    recent: Array<Omit<UsageRecord, "requestId" | "callerId">>;
}
export declare function summarizeUsage(dir: string, sinceMs?: number, limit?: number): UsageSummary;
/** Classify request source. Public must come from Worker-injected header. */
export declare function classifySource(headers: Record<string, any>, remoteAddress?: string): UsageSource;
//# sourceMappingURL=usage.d.ts.map