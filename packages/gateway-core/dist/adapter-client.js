export class HttpAdapterClient {
    baseUrl;
    token;
    constructor(baseUrl, token) {
        this.baseUrl = baseUrl;
        this.token = token;
    }
    headers() { return { authorization: "Bearer " + this.token, "content-type": "application/json" }; }
    async listModels() {
        const response = await fetch(this.baseUrl + "/internal/models", { headers: this.headers(), signal: AbortSignal.timeout(5000) });
        if (!response.ok)
            throw new Error("DSH adapter model discovery failed with HTTP " + response.status);
        const body = await response.json();
        return Array.isArray(body.data) ? body.data : [];
    }
    async health() {
        try {
            const response = await fetch(this.baseUrl + "/internal/health", { headers: this.headers(), signal: AbortSignal.timeout(2500) });
            if (!response.ok)
                return { status: "disconnected" };
            return await response.json();
        }
        catch {
            return { status: "disconnected" };
        }
    }
    async *generate(request, signal) {
        const response = await fetch(this.baseUrl + "/internal/generate", { method: "POST", headers: this.headers(), body: JSON.stringify(request), ...(signal ? { signal } : {}) });
        if (!response.ok || !response.body) {
            throw new Error("DSH adapter generation failed with HTTP " + response.status + ".");
        }
        const reader = response.body.getReader(), decoder = new TextDecoder();
        let buffer = "";
        const parse = (line) => {
            try {
                return JSON.parse(line);
            }
            catch {
                throw new Error("DSH adapter returned malformed NDJSON.");
            }
        };
        try {
            while (true) {
                const result = await reader.read();
                if (result.done)
                    break;
                buffer += decoder.decode(result.value, { stream: true });
                let split = buffer.indexOf("\n");
                while (split >= 0) {
                    const line = buffer.slice(0, split).trim();
                    buffer = buffer.slice(split + 1);
                    if (line)
                        yield parse(line);
                    split = buffer.indexOf("\n");
                }
            }
            buffer += decoder.decode();
            if (buffer.trim())
                yield parse(buffer.trim());
        }
        finally {
            if (signal?.aborted)
                await reader.cancel().catch(() => undefined);
            reader.releaseLock();
        }
    }
}
//# sourceMappingURL=adapter-client.js.map