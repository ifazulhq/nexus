import type { AIProviderId, AITokenUsage } from "./types";

export const DAILY_TOKEN_QUOTA = 100_000;
export const MAX_CONTEXT_CHARS = 12_000;
export const MAX_OUTPUT_TOKENS = 1_500;
export const PROVIDER_TIMEOUT_MS = 30_000;

/**
 * Conservative USD per 1M token estimate used strictly for user-facing cost visibility.
 * Never treated as an official billing invoice from the provider.
 */
const ESTIMATED_RATES_PER_MILLION: Record<
  AIProviderId,
  { input: number; output: number; embedding: number }
> = {
  gemini: { input: 0.15, output: 0.6, embedding: 0.025 },
  openai: { input: 0.15, output: 0.6, embedding: 0.02 },
};

export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

export function estimateChatCostUsd(provider: AIProviderId, usage: AITokenUsage): string {
  const rate = ESTIMATED_RATES_PER_MILLION[provider];
  const usd =
    (usage.promptTokens / 1_000_000) * rate.input +
    (usage.completionTokens / 1_000_000) * rate.output;
  return usd.toFixed(6);
}

export function estimateEmbeddingCostUsd(provider: AIProviderId, tokens: number): string {
  const rate = ESTIMATED_RATES_PER_MILLION[provider];
  return ((tokens / 1_000_000) * rate.embedding).toFixed(6);
}
