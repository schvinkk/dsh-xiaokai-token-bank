import { describe, expect, it } from "vitest";
import type { FastifyReply, FastifyRequest } from "fastify";
import { loadConfig } from "../src/config.js";
import { authHook } from "../src/security/auth.js";
describe("Gateway API authentication", () => {
  const key = "g".repeat(32);
  const hook = authHook(loadConfig({ GATEWAY_API_KEYS: key, DSH_ADAPTER_TOKEN: "a".repeat(32) }));
  it("accepts a Bearer key", async () => {
    const reply: any = { code: () => reply, send: () => reply };
    await hook({ url: "/v1/models", headers: { authorization: "Bearer " + key } } as FastifyRequest, reply as FastifyReply);
    expect(reply.statusCode).toBeUndefined();
  });
  it("accepts x-api-key and rejects invalid keys", async () => {
    const good: any = { code: (status: number) => { good.statusCode = status; return good; }, send: (body: unknown) => { good.body = body; return good; } };
    await hook({ url: "/v1/models", headers: { "x-api-key": key } } as FastifyRequest, good as FastifyReply);
    expect(good.statusCode).toBeUndefined();
    const bad: any = { code: (status: number) => { bad.statusCode = status; return bad; }, send: (body: unknown) => { bad.body = body; return bad; } };
    await hook({ url: "/v1/models", headers: { authorization: "Bearer wrong" } } as FastifyRequest, bad as FastifyReply);
    expect(bad.statusCode).toBe(401);
    expect(bad.body.error.code).toBe("invalid_api_key");
  });
  it("keeps the liveness endpoint public", async () => {
    const reply: any = { code: () => { throw new Error("should not reject health"); }, send: () => reply };
    await hook({ url: "/health", headers: {} } as FastifyRequest, reply as FastifyReply);
  });
});
