import type { AdapterClient, AdapterGenerateRequest, AdapterHealth, GatewayEvent, ModelDescriptor } from "@dsh-gateway/shared";
export class HttpAdapterClient implements AdapterClient {
  constructor(private readonly baseUrl: string, private readonly token: string) {}
  private headers(): HeadersInit { return { authorization: "Bearer " + this.token, "content-type": "application/json" }; }
  async listModels(): Promise<ModelDescriptor[]> {
    const response = await fetch(this.baseUrl + "/internal/models", { headers: this.headers(), signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error("DSH adapter model discovery failed with HTTP " + response.status);
    const body = await response.json() as { data?: ModelDescriptor[] };
    return Array.isArray(body.data) ? body.data : [];
  }
  async health(): Promise<AdapterHealth> {
    try {
      const response = await fetch(this.baseUrl + "/internal/health", { headers: this.headers(), signal: AbortSignal.timeout(2500) });
      if (!response.ok) return { status: "disconnected" };
      return await response.json() as AdapterHealth;
    } catch { return { status: "disconnected" }; }
  }
  async *generate(request: AdapterGenerateRequest, signal?: AbortSignal): AsyncIterable<GatewayEvent> {
    const response = await fetch(this.baseUrl + "/internal/generate", { method: "POST", headers: this.headers(), body: JSON.stringify(request), ...(signal ? { signal } : {}) });
    if (!response.ok || !response.body) {
      throw new Error("DSH adapter generation failed with HTTP " + response.status + ".");
    }
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = "";
    const parse = (line: string): GatewayEvent => {
      try { return JSON.parse(line) as GatewayEvent; }
      catch { throw new Error("DSH adapter returned malformed NDJSON."); }
    };
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        buffer += decoder.decode(result.value, { stream: true });
        let split = buffer.indexOf("\n");
        while (split >= 0) {
          const line = buffer.slice(0, split).trim();
          buffer = buffer.slice(split + 1);
          if (line) yield parse(line);
          split = buffer.indexOf("\n");
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) yield parse(buffer.trim());
    } finally {
      if (signal?.aborted) await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }
}
