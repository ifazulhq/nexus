import { AppError } from "@/lib/api/response";
import { isNonPlaceholderSecret } from "@/lib/env";
import { MAX_OUTPUT_TOKENS, PROVIDER_TIMEOUT_MS, estimateTokenCount } from "./pricing";
import type {
  AIEmbeddingResult,
  AIGenerateStreamInput,
  AIProviderAdapter,
  AIStreamChunk,
} from "./types";

function withTimeoutSignal(
  external?: AbortSignal,
  timeoutMs = PROVIDER_TIMEOUT_MS,
): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
  const onAbort = () => controller.abort(external?.reason);
  if (external) {
    if (external.aborted) controller.abort(external.reason);
    else external.addEventListener("abort", onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      external?.removeEventListener("abort", onAbort);
    },
  };
}

export class OpenAIProviderAdapter implements AIProviderAdapter {
  public readonly id = "openai" as const;
  public readonly capabilities = {
    streaming: true,
    toolCalling: true,
    embeddings: true,
    multimodal: true,
  };

  constructor(
    private readonly apiKey: string,
    public readonly chatModel: string,
    public readonly embeddingModel: string,
  ) {}

  isConfigured(): boolean {
    return isNonPlaceholderSecret(this.apiKey);
  }

  async *generateStream(input: AIGenerateStreamInput): AsyncGenerator<AIStreamChunk, void, void> {
    if (!this.isConfigured()) {
      throw new AppError("INTERNAL_ERROR", "OpenAI API key is not configured.", 503);
    }

    const { signal, cleanup } = withTimeoutSignal(input.signal);
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.chatModel,
          messages: input.messages,
          stream: true,
          stream_options: { include_usage: true },
          max_tokens: input.maxOutputTokens ?? MAX_OUTPUT_TOKENS,
          temperature: input.temperature ?? 0.3,
        }),
        signal,
      });

      if (!response.ok || !response.body) {
        const errCode = response.status === 429 ? "RATE_LIMITED" : "INTERNAL_ERROR";
        throw new AppError(
          errCode,
          `OpenAI request failed with status ${response.status}.`,
          response.status >= 400 && response.status < 600 ? response.status : 502,
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
            };
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) yield { textDelta: delta };
            if (parsed.usage) {
              yield {
                usage: {
                  promptTokens: parsed.usage.prompt_tokens ?? 0,
                  completionTokens: parsed.usage.completion_tokens ?? 0,
                  totalTokens: parsed.usage.total_tokens ?? 0,
                },
              };
            }
          } catch {
            // Skip malformed SSE lines
          }
        }
      }
    } finally {
      cleanup();
    }
  }

  async embedText(text: string, signal?: AbortSignal): Promise<AIEmbeddingResult | null> {
    if (!this.isConfigured() || !text.trim()) return null;
    const wrapped = withTimeoutSignal(signal, 15_000);
    try {
      const response = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.embeddingModel,
          input: text.slice(0, 8000),
        }),
        signal: wrapped.signal,
      });
      if (!response.ok) return null;
      const json = (await response.json()) as {
        data?: Array<{ embedding?: number[] }>;
        usage?: { total_tokens?: number };
      };
      const vector = json.data?.[0]?.embedding;
      if (!Array.isArray(vector) || vector.length === 0) return null;
      return {
        vector,
        model: this.embeddingModel,
        dimensions: vector.length,
        tokenEstimate: json.usage?.total_tokens ?? estimateTokenCount(text),
      };
    } catch {
      return null;
    } finally {
      wrapped.cleanup();
    }
  }
}
