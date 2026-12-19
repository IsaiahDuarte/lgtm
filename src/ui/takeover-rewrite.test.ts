import { describe, expect, it } from "vitest";
import { rewriteBlockLabel, rustModuleFor } from "./takeover-rewrite";

describe("rewriteBlockLabel", () => {
  it("prefers block.rustLabel over recomputing rustModuleFor(index)", () => {
    const label = rewriteBlockLabel({
      index: 0,
      label: "legacy_auth.js",
      rustLabel: "custom_core.rs",
      hitsLeft: 0,
      maxHits: 2,
    });
    expect(label).toBe("legacy_auth.js, rewritten as custom_core.rs");
  });

  it("falls back to rustModuleFor(index) when rustLabel is empty", () => {
    const label = rewriteBlockLabel({
      index: 2,
      label: "legacy_queue.js",
      rustLabel: "",
      hitsLeft: 0,
      maxHits: 1,
    });
    expect(label).toBe(`legacy_queue.js, rewritten as ${rustModuleFor(2)}`);
  });

  it("describes remaining hits before the block is smashed", () => {
    expect(
      rewriteBlockLabel({
        index: 1,
        label: "billing.php",
        rustLabel: "billing.rs",
        hitsLeft: 1,
        maxHits: 3,
      }),
    ).toBe("Smash billing.php, 1 hit left");
  });
});
