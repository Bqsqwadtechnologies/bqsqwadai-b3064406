import { afterEach, describe, expect, it, vi } from "vitest";
import { getMainChatOpenAiApiKey } from "@/lib/ai-gateway.server";

afterEach(() => vi.unstubAllEnvs());

describe("Main Chat credential isolation", () => {
  it("uses only the dedicated Main Chat key when one is configured", () => {
    vi.stubEnv("OPENAI_TEXT_CHAT_API_KEY", "main-chat-test-key");
    vi.stubEnv("service_account_api_key", "shared-test-key");
    vi.stubEnv("OPENAI_API_KEY", "another-shared-test-key");

    expect(getMainChatOpenAiApiKey()).toBe("main-chat-test-key");
  });

  it("does not fall back to shared OpenAI keys when the dedicated key is missing", () => {
    vi.stubEnv("OPENAI_TEXT_CHAT_API_KEY", "");
    vi.stubEnv("service_account_api_key", "shared-test-key");
    vi.stubEnv("OPENAI_API_KEY", "another-shared-test-key");

    expect(getMainChatOpenAiApiKey()).toBeUndefined();
  });
});
