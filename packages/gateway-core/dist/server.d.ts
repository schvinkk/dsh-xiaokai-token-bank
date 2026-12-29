import type { Config } from "./config.js";
export declare function startGatewayServer(config: Config, options?: {
    envPath?: string;
}): Promise<{
    close: () => Promise<void>;
}>;
//# sourceMappingURL=server.d.ts.map