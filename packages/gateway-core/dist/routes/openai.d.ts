import type { FastifyInstance } from "fastify";
import type { AdapterClient } from "@dsh-gateway/shared";
export declare function registerOpenAIRoutes(app: FastifyInstance, adapter: AdapterClient, visibleModels: () => Promise<any[]>, usageDir: string): Promise<void>;
//# sourceMappingURL=openai.d.ts.map