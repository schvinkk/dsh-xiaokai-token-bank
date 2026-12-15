import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
describe("Gateway configuration", () => {
  it("loads loopback defaults and separate strong secrets", () => {
    const config = loadConfig({ GATEWAY_API_KEYS: "g".repeat(32), DSH_ADAPTER_TOKEN: "a".repeat(32) });
    expect(config.host).toBe("127.0.0.1");
    expect(config.port).toBe(8787);
    expect(config.adapterUrl).toBe("http://127.0.0.1:8788");
  });
  it("rejects missing or weak credentials", () => {
    expect(() => loadConfig({})).toThrow(/GATEWAY_API_KEYS/);
    expect(() => loadConfig({ GATEWAY_API_KEYS: "short", DSH_ADAPTER_TOKEN: "a".repeat(32) })).toThrow(/GATEWAY_API_KEYS/);
    expect(() => loadConfig({ GATEWAY_API_KEYS: "g".repeat(32), DSH_ADAPTER_TOKEN: "short" })).toThrow(/DSH_ADAPTER_TOKEN/);
    expect(() => loadConfig({ GATEWAY_API_KEYS: "s".repeat(32), DSH_ADAPTER_TOKEN: "s".repeat(32) })).toThrow(/different secrets/);
  });
  it("validates ports and adapter URL", () => {
    const env = { GATEWAY_API_KEYS: "g".repeat(32), DSH_ADAPTER_TOKEN: "a".repeat(32), GATEWAY_PORT: "70000" };
    expect(() => loadConfig(env)).toThrow(/GATEWAY_PORT/);
    expect(() => loadConfig({ ...env, GATEWAY_PORT: "8787", DSH_ADAPTER_URL: "file:///tmp" })).toThrow(/plain HTTP/);
    expect(() => loadConfig({ ...env, GATEWAY_PORT: "8787", DSH_ADAPTER_URL: "http://192.168.1.20:8788" })).toThrow(/loopback host/);
    expect(() => loadConfig({ ...env, GATEWAY_PORT: "8787", DSH_ADAPTER_URL: "https://127.0.0.1:8788" })).toThrow(/plain HTTP/);
    expect(() => loadConfig({ ...env, GATEWAY_PORT: "8787", GATEWAY_HOST: "0.0.0.0" })).toThrow(/GATEWAY_ALLOW_LAN/);
  });
  it("allows opt-in LAN binding with a strong API key", () => {
    const config = loadConfig({ GATEWAY_API_KEYS: "g".repeat(32), DSH_ADAPTER_TOKEN: "a".repeat(32), GATEWAY_HOST: "0.0.0.0", GATEWAY_ALLOW_LAN: "true" });
    expect(config.host).toBe("0.0.0.0");
  });
});
