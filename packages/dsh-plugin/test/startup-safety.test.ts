import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apply } from "../src/index.js";
import type { DshPluginContext } from "../../dsh-adapter/src/dsh-types.js";

describe("DSH plugin startup safety", () => {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const effect = vi.fn();
  const ctx = { logger, effect } as unknown as DshPluginContext;

  beforeEach(() => {
    vi.stubEnv("DSH_ADAPTER_TOKEN", "");
    vi.stubEnv("GATEWAY_API_KEYS", "");
    vi.stubEnv("DSH_MANUAL_MODELS", "");
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("does not throw or register a runtime effect when the adapter token is missing", () => {
    expect(() => apply(ctx)).not.toThrow();
    expect(logger.warn).toHaveBeenCalledOnce();
    expect(effect).not.toHaveBeenCalled();
  });

  it("does not throw when gateway API keys are missing", () => {
    vi.stubEnv("DSH_ADAPTER_TOKEN", "a".repeat(48));
    expect(() => apply(ctx)).not.toThrow();
    expect(logger.error).toHaveBeenCalledOnce();
    expect(effect).not.toHaveBeenCalled();
  });
});
