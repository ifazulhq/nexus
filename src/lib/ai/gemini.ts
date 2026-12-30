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

export class GeminiProviderAdapter implements AIProviderAdapter {
  public readonly id = "gemini" as const;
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
      throw new AppError("INTERNAL_ERROR", "Gemini API key is not configured.", 503);
    }

    const systemParts = input.messages
      .filter((m) => m.role === "system")
      .map((m) => ({ text: m.content }));
    const contents = input.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.chatModel)}:streamGenerateContent?alt=sse`;
    const { signal, cleanup } = withTimeoutSignal(input.signal);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
          ...(systemParts.length > 0 ? { systemInstruction: { parts: systemParts } } : {}),
          contents,
          generationConfig: {
            maxOutputTokens: input.maxOutputTokens ?? MAX_OUTPUT_TOKENS,
            temperature: input.temperature ?? 0.3,
          },
        }),
        signal,
      });

      if (!response.ok || !response.body) {
        const errCode = response.status === 429 ? "RATE_LIMITED" : "INTERNAL_ERROR";
        throw new AppError(
          errCode,
          `Gemini request failed with status ${response.status}.`,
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
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
              usageMetadata?: {
                promptTokenCount?: number;
                candidatesTokenCount?: number;
                totalTokenCount?: number;
              };
            };
            const textDelta = parsed.candidates?.[0]?.content?.parts
              ?.map((p) => p.text ?? "")
              .join("");
            if (textDelta) yield { textDelta };
            if (parsed.usageMetadata) {
              yield {
                usage: {
                  promptTokens: parsed.usageMetadata.promptTokenCount ?? 0,
                  completionTokens: parsed.usageMetadata.candidatesTokenCount ?? 0,
                  totalTokens: parsed.usageMetadata.totalTokenCount ?? 0,
                },
              };
            }
          } catch {
            // Skip malformed SSE keepalive frames
          }
        }
      }
    } finally {
      cleanup();
    }
  }

  async embedText(text: string, signal?: AbortSignal): Promise<AIEmbeddingResult | null> {
    if (!this.isConfigured() || !text.trim()) return null;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.embeddingModel)}:embedContent`;
    const wrapped = withTimeoutSignal(signal, 15_000);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
          model: `models/${this.embeddingModel}`,
          content: { parts: [{ text: text.slice(0, 8000) }] },
        }),
        signal: wrapped.signal,
      });
      if (!response.ok) return null;
      const json = (await response.json()) as { embedding?: { values?: number[] } };
      const values = json.embedding?.values;
      if (!Array.isArray(values) || values.length === 0) return null;
      return {
        vector: values,
        model: this.embeddingModel,
        dimensions: values.length,
        tokenEstimate: estimateTokenCount(text),
      };
    } catch {
      return null;
    } finally {
      wrapped.cleanup();
    }
  }
}
