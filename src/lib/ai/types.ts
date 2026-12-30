export type AIProviderId = "gemini" | "openai";

export interface AIProviderCapabilities {
  streaming: boolean;
  toolCalling: boolean;
  embeddings: boolean;
  multimodal: boolean;
}

export interface AIChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AITokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AIStreamChunk {
  textDelta?: string;
  usage?: AITokenUsage;
}

export interface AIGenerateStreamInput {
  messages: AIChatMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface AIEmbeddingResult {
  vector: number[];
  model: string;
  dimensions: number;
  tokenEstimate: number;
}

export interface AIProviderAdapter {
  readonly id: AIProviderId;
  readonly chatModel: string;
  readonly embeddingModel: string;
  readonly capabilities: AIProviderCapabilities;
  isConfigured(): boolean;
  generateStream(input: AIGenerateStreamInput): AsyncGenerator<AIStreamChunk, void, void>;
  embedText(text: string, signal?: AbortSignal): Promise<AIEmbeddingResult | null>;
}

export interface AISourceChip {
  type: string;
  id: string;
  title: string;
  href: string;
  snippet: string;
}

export type AIStreamEvent =
  | {
      type: "message_start";
      conversationId: string;
      userMessageId: string;
      sources: AISourceChip[];
      provider: string | null;
      model: string | null;
    }
  | { type: "text_delta"; delta: string }
  | { type: "tool_proposed"; toolName: string; summary: string }
  | { type: "approval_required"; approvalId: string; summary: string }
  | { type: "tool_started"; toolName: string }
  | { type: "tool_completed"; toolName: string; summary: string }
  | { type: "tool_failed"; toolName: string; code: string }
  | {
      type: "message_completed";
      messageId: string;
      status: "COMPLETED" | "PARTIAL" | "CANCELLED";
      provider: string | null;
      model: string | null;
      usage: AITokenUsage | null;
      sources: AISourceChip[];
    }
  | { type: "stream_error"; code: string; message: string };
