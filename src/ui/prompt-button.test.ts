import { describe, expect, it } from "vitest";
import { promptSubtitle } from "./prompt-button";
import type { PromptStatus } from "./prompt-button";

const READY: PromptStatus = {
  cost: 1,
  canAfford: true,
  resetInSec: 0,
  modelName: "Quill",
  isTicketFull: false,
  showModel: false,
  isStreaming: false,
};

describe("promptSubtitle", () => {
  it("explains what tapping Prompt does in plain English", () => {
    expect(promptSubtitle(READY, "0s")).toBe("AI writes the code");
    expect(promptSubtitle({ ...READY, showModel: true }, "0s")).toBe("Quill writes the code");
  });

  it("prioritises tokens, then streaming, then a fully written ticket", () => {
    expect(promptSubtitle({ ...READY, canAfford: false, isStreaming: true }, "4s")).toBe(
      "Out of tokens · refills in 4s",
    );
    expect(promptSubtitle({ ...READY, isStreaming: true, isTicketFull: true }, "0s")).toBe(
      "AI is writing…",
    );
    expect(promptSubtitle({ ...READY, isTicketFull: true }, "0s")).toBe("Ticket's code is written");
  });
});
