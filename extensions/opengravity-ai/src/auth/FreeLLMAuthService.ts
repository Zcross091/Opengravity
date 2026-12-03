export const DEFAULT_FREELM_BASE_URL = "http://127.0.0.1:31415/v1";
const SECRET_KEY_ID = "opengravity.freellm.apiKey";
const SKIPPED_STATE_KEY = "opengravity.onboardingSkipped";

export interface SecretStoreLike {
  get(key: string): Thenable<string | undefined>;
  store(key: string, value: string): Thenable<void>;
  delete(key: string): Thenable<void>;
}

export interface GlobalStateLike {
  get<T>(key: string, defaultValue: T): T;
  update(key: string, value: unknown): Thenable<void>;
}

export interface ConfigStoreLike {
  getBaseUrl(): string;
  setBaseUrl(url: string): Promise<void>;
  getDefaultModel(): string;
  setDefaultModel(model: string): Promise<void>;
}

/**
 * Validates and normalizes a FreeLLM API base URL.
 * Only http: and https: protocols are permitted.
 */
export function normalizeAndValidateBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Base URL cannot be empty.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid Base URL format. Example: http://127.0.0.1:31415/v1");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Base URL must use http:// or https://.");
  }

  // Strip trailing slash for consistent endpoint concatenation
  return parsed.toString().replace(/\/+$/, "");
}

/**
 * Manages encrypted storage of the FreeLLM unified API key and onboarding state.
 */
export class FreeLLMAuthService {
  constructor(
    private readonly secrets: SecretStoreLike,
    private readonly globalState: GlobalStateLike,
    private readonly config: ConfigStoreLike
  ) {}

  async getApiKey(): Promise<string | undefined> {
    const key = await this.secrets.get(SECRET_KEY_ID);
    return key?.trim() || undefined;
  }

  async setApiKey(apiKey: string): Promise<void> {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      throw new Error("API key cannot be empty.");
    }
    await this.secrets.store(SECRET_KEY_ID, trimmed);
    await this.globalState.update(SKIPPED_STATE_KEY, false);
  }

  async clearApiKey(): Promise<void> {
    await this.secrets.delete(SECRET_KEY_ID);
  }

  isOnboardingSkipped(): boolean {
    return this.globalState.get<boolean>(SKIPPED_STATE_KEY, false);
  }

  async setOnboardingSkipped(skipped: boolean): Promise<void> {
    await this.globalState.update(SKIPPED_STATE_KEY, skipped);
  }

  getBaseUrl(): string {
    try {
      return normalizeAndValidateBaseUrl(this.config.getBaseUrl());
    } catch {
      return DEFAULT_FREELM_BASE_URL;
    }
  }

  async setBaseUrl(rawUrl: string): Promise<string> {
    const normalized = normalizeAndValidateBaseUrl(rawUrl);
    await this.config.setBaseUrl(normalized);
    return normalized;
  }

  getDefaultModel(): string {
    return this.config.getDefaultModel();
  }

  async setDefaultModel(modelId: string): Promise<void> {
    await this.config.setDefaultModel(modelId);
  }
}
