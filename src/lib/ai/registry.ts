import { getServerEnv } from "@/lib/env";
import { GeminiProviderAdapter } from "./gemini";
import { OpenAIProviderAdapter } from "./openai";
import type { AIProviderAdapter, AIProviderId } from "./types";

let testOverrideProvider: AIProviderAdapter | null = null;

/**
 * Allows automated tests to inject a deterministic adapter without calling paid external APIs.
 * Never enabled in production code paths.
 */
export function setTestAIProviderOverride(adapter: AIProviderAdapter | null): void {
  testOverrideProvider = adapter;
}

export function getAIProvidersStatus() {
  const env = getServerEnv();
  const gemini = new GeminiProviderAdapter(
    env.GEMINI_API_KEY,
    env.GEMINI_CHAT_MODEL,
    env.GEMINI_EMBEDDING_MODEL,
  );
  const openai = new OpenAIProviderAdapter(
    env.OPENAI_API_KEY,
    env.OPENAI_CHAT_MODEL,
    env.OPENAI_EMBEDDING_MODEL,
  );

  return {
    preferredProvider: env.AI_DEFAULT_PROVIDER || null,
    providers: [
      {
        id: "gemini" as const,
        label: "Google Gemini",
        configured: gemini.isConfigured(),
        chatModel: gemini.chatModel,
        embeddingModel: gemini.embeddingModel,
        capabilities: gemini.capabilities,
      },
      {
        id: "openai" as const,
        label: "OpenAI",
        configured: openai.isConfigured(),
        chatModel: openai.chatModel,
        embeddingModel: openai.embeddingModel,
        capabilities: openai.capabilities,
      },
    ],
  };
}

export function resolveActiveAIProvider(preferred?: AIProviderId | null): AIProviderAdapter | null {
  if (testOverrideProvider) return testOverrideProvider;

  const env = getServerEnv();
  const gemini = new GeminiProviderAdapter(
    env.GEMINI_API_KEY,
    env.GEMINI_CHAT_MODEL,
    env.GEMINI_EMBEDDING_MODEL,
  );
  const openai = new OpenAIProviderAdapter(
    env.OPENAI_API_KEY,
    env.OPENAI_CHAT_MODEL,
    env.OPENAI_EMBEDDING_MODEL,
  );

  const pickOrder: AIProviderId[] =
    preferred === "openai" || (!preferred && env.AI_DEFAULT_PROVIDER === "openai")
      ? ["openai", "gemini"]
      : ["gemini", "openai"];

  for (const id of pickOrder) {
    const candidate = id === "gemini" ? gemini : openai;
    if (candidate.isConfigured()) return candidate;
  }

  return null;
}
