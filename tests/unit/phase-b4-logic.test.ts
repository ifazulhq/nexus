import { describe, expect, it } from "vitest";
import {
  estimateChatCostUsd,
  estimateEmbeddingCostUsd,
  estimateTokenCount,
} from "@/lib/ai/pricing";
import { classifyQuerySources } from "@/domains/intelligence/rag";
import { NEXUS_SYSTEM_PROMPT, buildAutoTitleFromPrompt } from "@/domains/intelligence/service";
import { detectSensitiveMemoryContent } from "@/domains/memory/service";

describe("Phase B4 AI Intelligence logic, pricing, safety & sensitive memory filter", () => {
  it("classifies strict finance and document domains accurately", () => {
    const fin = classifyQuerySources("How much did I spend on subscriptions this month?");
    expect(fin.strictDomain).toBe("finance");
    expect(fin.entityTypes).toContain("transaction");
    expect(fin.entityTypes).toContain("subscription");

    const doc = classifyQuerySources("Summarize the uploaded PDF lease contract");
    expect(doc.strictDomain).toBe("document");
    expect(doc.entityTypes).toContain("document");

    const mixed = classifyQuerySources("Check my receipt document expenses");
    expect(mixed.strictDomain).toBeNull();
  });

  it("blocks secrets and sensitive credentials from entering long-term memory", () => {
    expect(detectSensitiveMemoryContent("My OpenAI key is sk-1234567890abcdefghijklmnop")).toMatch(
      /API key/i,
    );
    expect(detectSensitiveMemoryContent("My SSN is 123-45-6789")).toMatch(/SSN/i);
    expect(detectSensitiveMemoryContent("My password is correct-horse-battery")).toMatch(
      /credential/i,
    );
    expect(detectSensitiveMemoryContent("Card number 4111 1111 1111 1111")).toMatch(/card/i);
    expect(
      detectSensitiveMemoryContent("I prefer morning deep-work blocks before 11 AM."),
    ).toBeNull();
  });

  it("estimates token counts, costs, auto titles, and includes prompt-injection defense in system prompt", () => {
    expect(estimateTokenCount("hello world")).toBeGreaterThan(0);
    expect(
      estimateChatCostUsd("gemini", {
        promptTokens: 1_000_000,
        completionTokens: 1_000_000,
        totalTokens: 2_000_000,
      }),
    ).toBe("0.750000");
    expect(estimateEmbeddingCostUsd("openai", 1_000_000)).toBe("0.020000");
    expect(buildAutoTitleFromPrompt("A".repeat(80)).length).toBeLessThanOrEqual(52);
    expect(NEXUS_SYSTEM_PROMPT).toContain("<untrusted_workspace_data>");
  });
});
