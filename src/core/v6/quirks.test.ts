import { describe, expect, it } from "vitest";
import { BRAND } from "../content/brand";
import { checkBrandText } from "../content/brand-guard";
import type { EditorHunk } from "../domain-types";
import { effectiveV6CashMultiplier, effectiveV6SpeedMultiplier } from "../formulas-v6";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { dollars, ratio, seconds, tokens, users } from "../units";
import { maybePayTestNecromancer, maybeTriggerAgentWander } from "./quirks";

function makePendingHunk(id = "h-1"): EditorHunk {
  return {
    id,
    ticketId: "t-1",
    templateId: "tpl-1",
    filePath: "src/app.ts",
    lines: [{ lineNumber: 1, kind: "add", text: "export const ok = true;" }],
    bug: null,
    streamProgress: ratio(1),
    status: "pending",
    reviewedByPlayer: false,
    laneIndex: 0,
    createdAtSec: seconds(0),
  };
}

describe("P1-2 Exploitable Model Quirks", () => {
  it("pays Test Necromancer bounty when YOLO stance deleted_tests are caught with coverage_gate", () => {
    const base = createInitialState(10);
    const state: GameState = {
      ...base,
      v6: { ...base.v6, stance: "yolo" },
      product: { ...base.product, dollarsPerSec: dollars(50) },
      upgrades: { ...base.upgrades, practices: { coverage_gate: 1 } },
    };

    const res = maybePayTestNecromancer(state, "pr-9", "deleted_tests");
    const ev = res.events.find((e) => e.type === "TestNecromancerBounty");
    expect(ev).toBeDefined();
    expect(res.state.v6.quirks.necromancerCount).toBe(1);
    expect(res.state.currencies.dollars).toBeGreaterThan(0);

    // Does not pay for non-deleted_tests bugs or non-YOLO stance.
    expect(maybePayTestNecromancer(state, "pr-9", "stub").events).toHaveLength(0);
    const standardStance: GameState = {
      ...state,
      v6: { ...state.v6, stance: "standard" },
    };
    expect(maybePayTestNecromancer(standardStance, "pr-9", "deleted_tests").events).toHaveLength(0);
  });

  it("triggers Agent Wander viral (+users) and broke outcomes deterministically on quill-agent", () => {
    let sawViral = false;
    let sawBroke = false;
    for (let seed = 1; seed <= 400 && (!sawViral || !sawBroke); seed += 1) {
      const base = createInitialState(seed);
      const state: GameState = {
        ...base,
        clock: { ...base.clock, act: 2, elapsedSec: seconds(200) },
        model: { ...base.model, activeModelId: "quill-agent" },
        product: { ...base.product, users: users(500) },
      };
      const res = maybeTriggerAgentWander(state);
      const ev = res.events.find((e) => e.type === "AgentWandered");
      if (ev?.type === "AgentWandered") {
        const brandErrors: string[] = [];
        checkBrandText(`wander.${ev.outcome}`, ev.caption, brandErrors);
        expect(brandErrors).toEqual([]);
        expect(ev.caption.startsWith(`${BRAND} `)).toBe(true);
        if (ev.outcome === "viral") {
          sawViral = true;
          expect(ev.usersGained).toBeGreaterThan(0);
          expect(res.state.product.users).toBeGreaterThan(state.product.users);
        } else {
          sawBroke = true;
          expect(ev.usersGained).toBe(0);
          expect(res.state.prod.coverageDebt).toBeGreaterThan(state.prod.coverageDebt);
        }
        // Cooldown prevents immediate re-trigger.
        const second = maybeTriggerAgentWander(res.state);
        expect(second.events).toHaveLength(0);
      }
    }
    expect(sawViral).toBe(true);
    expect(sawBroke).toBe(true);
  });

  it("primes a guaranteed 10x Engineer crit on TapThinkingBubble and consumes it on next accept", () => {
    const base = createInitialState(33);
    const state: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      model: { ...base.model, activeModelId: "quill-3-reasoning" },
      tutorial: { ...base.tutorial, introCompleted: true },
      thinkingBubbleText: "Let me double-check my double-check...",
      editor: { ...base.editor, hunks: [makePendingHunk("h-prime")] },
      currencies: { ...base.currencies, tokens: tokens(50) },
    };

    const tapped = step(state, { type: "TapThinkingBubble" });
    expect(tapped.state.v6.quirks.critPrimed).toBe(true);
    expect(tapped.state.v6.quirks.bubbleTappedForStall).toBe(true);
    expect(tapped.state.v6.quirks.bubblesTapped).toBe(1);
    expect(tapped.events.some((e) => e.type === "CritPrimed")).toBe(true);

    // Rapid re-tapping the same stall does NOT farm bubblesTapped or emit extra CritPrimed.
    const retapped = step(tapped.state, { type: "TapThinkingBubble" });
    expect(retapped.state.v6.quirks.bubblesTapped).toBe(1);
    expect(retapped.events.some((e) => e.type === "CritPrimed")).toBe(false);

    const accepted = step(retapped.state, { type: "AcceptHunk", hunkId: "h-prime" });
    const crit = accepted.events.find((e) => e.type === "HunkCritted");
    expect(crit).toBeDefined();
    if (crit?.type === "HunkCritted") {
      expect(crit.primed).toBe(true);
    }
    expect(accepted.state.v6.quirks.critPrimed).toBe(false);

    // Even after consuming critPrimed, tapping the SAME stall again cannot re-prime or farm taps.
    const tappedAgain = step(accepted.state, { type: "TapThinkingBubble" });
    expect(tappedAgain.state.v6.quirks.critPrimed).toBe(false);
    expect(tappedAgain.state.v6.quirks.bubblesTapped).toBe(1);
  });

  it("activates 45s Merge Lord (x2 cash & speed) after 3 consecutive resolved conflicts", () => {
    const base = createInitialState(55);
    const withConflict = (s: GameState): GameState => ({
      ...s,
      clock: { ...s.clock, act: 3, careerLevel: "senior" },
      mergeConflict: {
        id: "mc-1",
        laneA: 0,
        laneB: 1,
        filePath: "src/api.ts",
        oursSnippet: "return ok;",
        theirsSnippet: "return null;",
        correctSide: "ours",
        hint: "Keep ok",
        contextBefore: ["a", "b"],
        contextAfter: ["c", "d"],
        createdAtSec: seconds(10),
        remainingSec: seconds(15),
        durationSec: seconds(15),
      },
    });

    const r1 = step(withConflict(base), { type: "ResolveMergeConflict", choice: "ours" });
    expect(r1.state.v6.quirks.mergeLordChain).toBe(1);
    expect(r1.events.some((e) => e.type === "MergeLordProgress" && e.chain === 1)).toBe(true);

    const r2 = step(withConflict(r1.state), { type: "ResolveMergeConflict", choice: "ours" });
    expect(r2.state.v6.quirks.mergeLordChain).toBe(2);

    const r3 = step(withConflict(r2.state), { type: "ResolveMergeConflict", choice: "ours" });
    expect(r3.state.v6.quirks.mergeLordChain).toBe(0);
    expect(r3.state.v6.quirks.mergeLordRemainingSec).toBeGreaterThanOrEqual(45);
    expect(r3.events.some((e) => e.type === "MergeLordActivated")).toBe(true);
    expect(effectiveV6CashMultiplier(r3.state)).toBeGreaterThanOrEqual(2);
    expect(effectiveV6SpeedMultiplier(r3.state)).toBeGreaterThanOrEqual(2);

    const expired = step(r3.state, { type: "Tick", dt: seconds(60) });
    expect(expired.state.v6.quirks.mergeLordRemainingSec).toBe(0);
    expect(expired.events.some((e) => e.type === "MergeLordEnded")).toBe(true);
  });
});
