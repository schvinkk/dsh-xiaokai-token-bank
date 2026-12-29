#!/usr/bin/env node
import { config as loadDotEnv } from "dotenv";
import { loadConfig } from "./config.js";
import { startGatewayServer } from "./server.js";
loadDotEnv();
try {
    await startGatewayServer(loadConfig());
}
catch (error) {
    process.stderr.write("DSH Model Gateway failed to start: " + (error instanceof Error ? error.message : String(error)) + "\n");
    process.exitCode = 1;
}
//# sourceMappingURL=index.js.map