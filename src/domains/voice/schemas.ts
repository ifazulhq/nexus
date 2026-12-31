import { z } from "zod";

export const VOICE_LANGUAGES = [
  { code: "en-US", label: "English (US)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "es-ES", label: "Spanish" },
  { code: "fr-FR", label: "French" },
  { code: "de-DE", label: "German" },
  { code: "hi-IN", label: "Hindi" },
  { code: "ja-JP", label: "Japanese" },
] as const;

export const voiceLanguageSchema = z.enum([
  "en-US",
  "en-GB",
  "es-ES",
  "fr-FR",
  "de-DE",
  "hi-IN",
  "ja-JP",
]);

export const createVoiceTranscriptSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    language: voiceLanguageSchema.default("en-US"),
    transcript: z.string().trim().min(1).max(2000),
    source: z.enum(["web_speech", "manual_input"]).default("manual_input"),
  })
  .strict();

export const confirmVoiceCommandSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    approvalHash: z.string().trim().length(64),
    decision: z.enum(["confirm", "dismiss"]),
  })
  .strict();
