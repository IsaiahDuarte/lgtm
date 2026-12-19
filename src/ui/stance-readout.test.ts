import { describe, expect, it } from "vitest";
import { PROMPT_STANCES } from "../core/content/v6/prompt-stances";
import { stanceReadout } from "./stance-readout";

describe("stanceReadout", () => {
  it("matches V6_TUNING numbers cleanly in Act 2 (no Swarm copy)", () => {
    expect(stanceReadout("standard", false)).toEqual({
      sub: "baseline",
      gain: "Baseline · no modifiers",
      cost: "1× tokens",
    });
    expect(stanceReadout("careful", false)).toEqual({
      sub: "−35% bugs",
      gain: "−35% bugs",
      cost: "−26% speed",
    });
    expect(stanceReadout("ultra", false)).toEqual({
      sub: "+8% crit",
      gain: "+1 credit/hunk · +8% crit",
      cost: "2× tokens",
    });
    expect(stanceReadout("yolo", false)).toEqual({
      sub: "+35% pay",
      gain: "+39% speed · +35% pay",
      cost: "+50% bugs · tech debt",
    });
  });

  it("adds Swarm auto-review policy copy in Act 3 with proper typography", () => {
    expect(stanceReadout("standard", true).cost).toBe("1× tokens · Swarm reviews 50%");
    expect(stanceReadout("careful", true).gain).toBe("−35% bugs · Swarm reviews 100%");
    expect(stanceReadout("ultra", true).cost).toBe("2× tokens · Swarm reviews 50%");
    expect(stanceReadout("yolo", true).cost).toBe("+50% bugs · tech debt · no Swarm review");

    for (const def of PROMPT_STANCES) {
      for (const isAct3 of [false, true]) {
        const r = stanceReadout(def.stance, isAct3);
        const all = `${r.sub} ${r.gain} ${r.cost}`;
        expect(all).not.toMatch(/\d+x\b/);
        expect(all).not.toMatch(/-\d/);
        if (!isAct3) expect(all).not.toContain("Swarm");
      }
    }
  });
});
