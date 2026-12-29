export interface Config {
    host: string;
    port: number;
    apiKeys: Set<string>;
    adapterUrl: string;
    adapterToken: string;
    hiddenModels: Set<string>;
    logLevel: string;
}
export declare function loadConfig(env?: NodeJS.ProcessEnv): Config;
//# sourceMappingURL=config.d.ts.map