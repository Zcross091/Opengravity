import { describe, expect, it } from "vitest";
import {
  DEFAULT_FREELM_BASE_URL,
  FreeLLMAuthService,
  normalizeAndValidateBaseUrl,
} from "../auth/FreeLLMAuthService";

describe("normalizeAndValidateBaseUrl", () => {
  it("normalizes trailing slashes on valid http/https URLs", () => {
    expect(normalizeAndValidateBaseUrl("http://127.0.0.1:31415/v1/")).toBe(
      "http://127.0.0.1:31415/v1"
    );
    expect(normalizeAndValidateBaseUrl("https://llm.local/v1///")).toBe("https://llm.local/v1");
  });

  it("rejects non-http protocols", () => {
    expect(() => normalizeAndValidateBaseUrl("file:///etc/passwd")).toThrow(/http/);
    expect(() => normalizeAndValidateBaseUrl("javascript:alert(1)")).toThrow(/http/);
  });

  it("rejects empty or malformed URLs", () => {
    expect(() => normalizeAndValidateBaseUrl("")).toThrow();
    expect(() => normalizeAndValidateBaseUrl("not-a-url")).toThrow();
  });
});

describe("FreeLLMAuthService", () => {
  function createMockService() {
    const secrets = new Map<string, string>();
    const state = new Map<string, unknown>();
    let baseUrl = DEFAULT_FREELM_BASE_URL;
    let defaultModel = "";

    const service = new FreeLLMAuthService(
      {
        get: async (k) => secrets.get(k),
        store: async (k, v) => {
          secrets.set(k, v);
        },
        delete: async (k) => {
          secrets.delete(k);
        },
      },
      {
        get: <T>(k: string, d: T) => (state.has(k) ? (state.get(k) as T) : d),
        update: async (k, v) => {
          state.set(k, v);
        },
      },
      {
        getBaseUrl: () => baseUrl,
        setBaseUrl: async (u) => {
          baseUrl = u;
        },
        getDefaultModel: () => defaultModel,
        setDefaultModel: async (m) => {
          defaultModel = m;
        },
      }
    );

    return { service, secrets };
  }

  it("stores and retrieves the FreeLLM API key securely and clears skip flag", async () => {
    const { service, secrets } = createMockService();
    await service.setOnboardingSkipped(true);
    expect(service.isOnboardingSkipped()).toBe(true);

    await service.setApiKey("freellmapi-test-key-123");
    expect(await service.getApiKey()).toBe("freellmapi-test-key-123");
    expect(secrets.get("opengravity.freellm.apiKey")).toBe("freellmapi-test-key-123");
    expect(service.isOnboardingSkipped()).toBe(false);

    await service.clearApiKey();
    expect(await service.getApiKey()).toBeUndefined();
  });
});
