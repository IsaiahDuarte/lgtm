import { describe, expect, it } from "vitest";
import type { VibeCheckView } from "../core/selectors/v6-selectors";
import { ratio, seconds } from "../core/units";
import { REEL_CADENCE_MS, REEL_TOTAL_MS, reelFrames } from "./reel-frames";
import {
  VIBE_FACES,
  buildVibeCta,
  rollingText,
  vibeFace,
  vibePayoutText,
} from "./vibe-check-model";

function vibeView(patch: Partial<VibeCheckView> = {}): VibeCheckView {
  const odds = {
    win: ratio(0.65),
    warn: ratio(0.25),
    fire: ratio(0.1),
    winPct: 65,
    warnPct: 25,
    firePct: 10,
  };
  return {
    unlocked: true,
    offer: { prId: "pr-7", prNumber: 7, odds, payoutMult: 3 },
    pending: null,
    odds,
    winStreak: 0,
    lastOutcome: null,
    lastCaption: null,
    lastPrId: null,
    ...patch,
  };
}

describe("vibe-check-model", () => {
  it("builds phone/wide CTA labels, three odds segments, and accessible spoken odds", () => {
    const cta = buildVibeCta(vibeView(), false);
    expect(cta).toEqual({
      prId: "pr-7",
      short: "Vibe ×3",
      long: "Ship it blind ×3 · 65 / 25 / 10%",
      ariaLabel:
        "Vibe check: ship PR 7 blind for 3 times rewards. 65 percent works, 25 percent works on my machine, 10 percent incident.",
      segments: [
        { outcome: "win", widthPct: "65%" },
        { outcome: "warn", widthPct: "25%" },
        { outcome: "fire", widthPct: "10%" },
      ],
    });
  });

  it("hides the CTA when locked, when Fix outranks it, when pending, or with no offer", () => {
    expect(buildVibeCta(vibeView({ unlocked: false }), false)).toBeNull();
    expect(buildVibeCta(vibeView(), true)).toBeNull();
    expect(buildVibeCta(vibeView({ offer: null }), false)).toBeNull();
    const pending = {
      prId: "pr-7",
      outcome: "win" as const,
      odds: { win: ratio(0.65), warn: ratio(0.25), fire: ratio(0.1) },
      multiplier: 3,
      revealAtSec: seconds(12),
    };
    expect(buildVibeCta(vibeView({ pending }), false)).toBeNull();
  });

  it("resolves reel faces, payout text, reduced-motion rolling copy and decelerating reel frames", () => {
    expect(vibeFace("win").iconId).toBe("check");
    expect(vibeFace("warn").word).toBe("MY MACHINE");
    expect(vibeFace("fire").iconId).toBe("flame");
    expect(vibePayoutText(1.5)).toBe("×1.5");
    expect(vibePayoutText(3)).toBe("×3");
    expect(rollingText(vibeView())).toBe("Rolling… 65 / 25 / 10%");

    const frames = reelFrames(VIBE_FACES, vibeFace("fire"));
    expect(frames).toHaveLength(REEL_CADENCE_MS.length + 1);
    expect(frames[0]?.atMs).toBe(0);
    expect(frames[frames.length - 1]).toEqual({ face: vibeFace("fire"), atMs: REEL_TOTAL_MS });
  });
});
