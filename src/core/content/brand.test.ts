import { describe, expect, it } from "vitest";
import { BRAND, brandedName, TIER_NAMES, tierName } from "./brand";
import { checkBrandText, validateCoreBrandCopy } from "./brand-guard";

describe("V7 Teraflop brand & real-AI-name guard", () => {
  it("passes with zero legacy Quill/Parallax or real AI model names across all core content", () => {
    expect(validateCoreBrandCopy()).toEqual([]);
  });

  it("flags legacy Quill and Parallax strings while accepting Teraflop names", () => {
    const violations: string[] = [];
    checkBrandText("sample-legacy", "Quill Agent from Parallax Labs and OpenQuill", violations);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("Quill");
    expect(violations[0]).toContain("Parallax");
    expect(violations[0]).toContain("OpenQuill");

    const legacyEnvErrors: string[] = [];
    checkBrandText("legacy-env", "ENV PARALLAX_API_KEY=demo", legacyEnvErrors);
    expect(legacyEnvErrors).toHaveLength(1);
    expect(legacyEnvErrors[0]).toContain("[brand]");
    expect(legacyEnvErrors[0]).toContain("PARALLAX");

    const clean: string[] = [];
    checkBrandText("brand", BRAND, clean);
    checkBrandText("tiers", Object.values(TIER_NAMES).join(", "), clean);
    checkBrandText(
      "branded",
      [
        brandedName("starter"),
        brandedName("fast"),
        brandedName("workhorse"),
        brandedName("heavy"),
        brandedName("flagship"),
        tierName("fast"),
        "TERAFLOP.md",
      ].join(" "),
      clean,
    );
    expect(clean).toEqual([]);
  });

  it("blocks every real AI model and vendor product name on the V7 §4 blocklist", () => {
    const blockedSamples = [
      "Read CLAUDE.md before coding",
      "ENV CLAUDE_API_KEY=demo",
      "ENV OPENAI_API_KEY=demo",
      "Switched to Haiku for speed",
      "Sonnet wrote this function",
      "Opus is thinking",
      "Fable tier unlocked",
      "Flash tier latency spike",
      "Nano model autocomplete",
      "Nova endpoint timeout",
      "Titan weights loaded",
      "Asked ChatGPT to fix prod",
      "Powered by GPT-4o and gpt5",
      "OpenAI API outage",
      "Anthropic rate limit",
      "Gemini Pro latency",
      "Codex autocomplete",
      "GitHub Copilot tab",
      "Running Llama locally",
      "Mistral endpoint 503",
      "Grok answered the ticket",
      "DeepSeek reasoning loop",
      "Searched on Perplexity",
      "Assigned it to Devin",
    ];
    for (const sample of blockedSamples) {
      const errors: string[] = [];
      checkBrandText("blocklist", sample, errors);
      expect(errors, sample).toHaveLength(1);
      expect(errors[0], sample).toContain("[real-ai]");
    }
  });
});
