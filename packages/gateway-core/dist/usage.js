import { appendFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
export function usageFilePath(dir) {
    return join(dir, "gateway-usage.jsonl");
}
export function recordUsage(dir, rec) {
    try {
        appendFileSync(usageFilePath(dir), JSON.stringify(rec) + "\n", "utf8");
    }
    catch {
        // usage logging must never break the request
    }
}
export function summarizeUsage(dir, sinceMs = 0, limit = 20) {
    const empty = {
        totalRequests: 0, totalTokens: 0, promptTokens: 0, completionTokens: 0,
        bySource: {}, byModel: {}, byCaller: {}, recent: [],
    };
    const p = usageFilePath(dir);
    if (!existsSync(p))
        return empty;
    let lines;
    try {
        lines = readFileSync(p, "utf8").split("\n").filter(Boolean);
    }
    catch {
        return empty;
    }
    const rows = [];
    for (const line of lines) {
        try {
            const r = JSON.parse(line);
            if (typeof r.ts === "number" && r.ts >= sinceMs)
                rows.push(r);
        }
        catch {
            // skip malformed lines
        }
    }
    const bump = (m, k, tokens) => {
        const e = m[k] || (m[k] = { requests: 0, tokens: 0 });
        e.requests += 1;
        e.tokens += tokens;
    };
    for (const r of rows) {
        empty.totalRequests += 1;
        empty.totalTokens += r.totalTokens || 0;
        empty.promptTokens += r.promptTokens || 0;
        empty.completionTokens += r.completionTokens || 0;
        bump(empty.bySource, r.source || "local", r.totalTokens || 0);
        bump(empty.byModel, r.model || "unknown", r.totalTokens || 0);
        if (r.callerId)
            bump(empty.byCaller, r.callerId, r.totalTokens || 0);
    }
    empty.recent = rows.slice(-limit).reverse().map((r) => ({
        ts: r.ts, source: r.source, model: r.model,
        promptTokens: r.promptTokens, completionTokens: r.completionTokens,
        totalTokens: r.totalTokens, status: r.status, latencyMs: r.latencyMs,
    }));
    return empty;
}
/** Classify request source. Public must come from Worker-injected header. */
export function classifySource(headers, remoteAddress) {
    const explicit = String(headers["x-gateway-source"] || "").toLowerCase();
    if (explicit === "public" || explicit === "lan" || explicit === "local")
        return explicit;
    const addr = String(remoteAddress || "");
    if (addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1")
        return "local";
    if (/^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(addr))
        return "lan";
    return "public";
}
//# sourceMappingURL=usage.js.map