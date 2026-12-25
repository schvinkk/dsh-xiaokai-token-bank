import { timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Config } from "../config.js";
function suppliedKey(request: FastifyRequest): string {
  const rawAuthorization = request.headers.authorization;
  const authorization = Array.isArray(rawAuthorization) ? rawAuthorization[0] ?? "" : rawAuthorization ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (match?.[1]) return match[1];
  const raw = request.headers["x-api-key"];
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}
export function authHook(config: Config) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const publicPath = request.url.split("?")[0] ?? "";
    const exactPublic = ["/health", "/info", "/info/usage", "/info/contribute"];
    const isAccountPath = publicPath === "/info/account" || publicPath.startsWith("/info/account/");
    if (exactPublic.includes(publicPath) || isAccountPath) return;
    const supplied = Buffer.from(suppliedKey(request));
    const valid = [...config.apiKeys].some(key => {
      const expected = Buffer.from(key);
      return expected.length === supplied.length && timingSafeEqual(expected, supplied);
    });
    if (!valid) return reply.code(401).send({ error: { message: "Invalid or missing API key", type: "authentication_error", code: "invalid_api_key" } });
  };
}
