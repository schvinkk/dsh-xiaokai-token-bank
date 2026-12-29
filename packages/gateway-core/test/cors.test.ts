import { describe, expect, it } from "vitest";
import { corsOrigin } from "../src/cors.js";

describe("CORS 白名单判定", () => {
  it("只放行本机来源", () => {
    expect(corsOrigin("http://localhost:5173")).toBe("http://localhost:5173");
    expect(corsOrigin("http://127.0.0.1:8788")).toBe("http://127.0.0.1:8788");
    expect(corsOrigin("http://[::1]:8788")).toBe("http://[::1]:8788");
  });

  it("拒绝外部来源与畸形 Origin", () => {
    expect(corsOrigin("https://evil.example.com")).toBe("");
    expect(corsOrigin("")).toBe("");
    expect(corsOrigin("not-a-url")).toBe("");
    // 伪装成 loopback 的字符串不能绕过
    expect(corsOrigin("http://localhost.evil.com")).toBe("");
  });
});
