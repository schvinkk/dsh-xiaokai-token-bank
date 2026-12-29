import type { AdapterClient, AdapterGenerateRequest, AdapterHealth, GatewayEvent, ModelDescriptor } from "@dsh-gateway/shared";
export declare class HttpAdapterClient implements AdapterClient {
    private readonly baseUrl;
    private readonly token;
    constructor(baseUrl: string, token: string);
    private headers;
    listModels(): Promise<ModelDescriptor[]>;
    health(): Promise<AdapterHealth>;
    generate(request: AdapterGenerateRequest, signal?: AbortSignal): AsyncIterable<GatewayEvent>;
}
//# sourceMappingURL=adapter-client.d.ts.map