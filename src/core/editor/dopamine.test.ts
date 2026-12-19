import { describe, expect, it } from "vitest";
import { ACT2_LATE_TICKETS } from "../content/act23/tickets-act2-late";
import { getStoryTicketsForAct } from "../content/catalog";
import { DOPAMINE_TUNING } from "../content/dopamine-tuning";
import { EVENTS_TUNING } from "../content/events";
import type { EditorHunk, PullRequest } from "../domain-types";
import {
  comboMultiplierForCount,
  effectiveAgentQueueCap,
  effectiveBugChance,
  effectiveComboMultiplier,
  effectiveHunkCredit,
  effectiveResumeMultiplier,
  estimatedHunksRemaining,
  estimatedTotalHunksForTicket,
} from "../formulas";
import { eagleEyeCatchBountyDollars, effectiveShipRewards } from "../formulas-v1";
import { getTicketDef, makeFillerTicketId } from "../progression/tickets";
import { parseSave, serializeSave } from "../save/save-codec";
import { getDerivedStats } from "../selectors/selectors";
import { getActivePrStageSnapshot } from "../selectors/stage-selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, hunkCount, ratio, seconds, tokens } from "../units";

function makeHunk(id: string, withBug = false): EditorHunk {
  const fix = withBug ? { fixedText: "  return rec?.val ?? 0;", fixedKind: "add" as const } : {};
  return {
    id,
    laneIndex: 0,
    ticketId: "t-03-loading-spinner",
    templateId: "ht-act1-claim-lookup",
    filePath: "src/claims.ts",
    lines: [
      { lineNumber: 1, kind: "context", text: "export function ok() {" },
      {
        lineNumber: 2,
        kind: "add",
        text: withBug ? "  return rec.val;" : "  return rec?.val ?? 0;",
        ...fix,
      },
      { lineNumber: 3, kind: "context", text: "}" },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: withBug
      ? { id: `bug-${id}`, bugType: "null_check", severity: "minor", lineIndex: 1, tell: "null" }
      : null,
    reviewedByPlayer: false,
    createdAtSec: seconds(1),
  };
}

function makeDeployPr(id: string, ticketId: string): PullRequest {
  return {
    id,
    ticketId,
    commitHashes: [],
    stage: "deploy",
    stageRemainingSec: seconds(0.1),
    stageDurationSec: seconds(2),
    status: "active",
    ciChecksPassed: 4,
    ciChecksTotal: 4,
    bugs: [],
    reviewer: "none",
    bounce: null,
  };
}

function postTutorialState(seed: number): GameState {
  const base = createInitialState(seed);
  return {
    ...base,
    tutorial: { ...base.tutorial, introCompleted: true },
    sprint: {
      ...base.sprint,
      activeTicketId: "t-05-claims-table",
      hunksRequiredForTicket: hunkCount(50),
      hunksCommittedInTicket: hunkCount(0),
    },
    stats: { ...base.stats, careerTicketsShipped: 5, ticketsShipped: 5 },
    product: { ...base.product, arr: arr(180_000) },
  };
}

describe("V6 P0 dopamine loop: automation, bug cap, hunk credit, combos/crits/jackpots, blitz & job hop", () => {
  it("P0-1: agent auto-prompt queues multiple pending hunks per lane up to effectiveAgentQueueCap", () => {
    const base = createInitialState(10);
    expect(effectiveAgentQueueCap(base)).toBe(2);
    const scaled: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      currencies: { ...base.currencies, tokens: tokens(120), tokenCap: tokens(120) },
      model: {
        ...base.model,
        activeModelId: "quill-agent",
        availableModelIds: ["tab-complete", "quill-agent"],
        unlockedModelIds: ["tab-complete", "quill-agent"],
      },
      upgrades: { ...base.upgrades, tools: { merge_queue: 2, context_boost: 5 } },
      sprint: {
        ...base.sprint,
        activeTicketId: "t2-01-ai-summary-button",
        hunksRequiredForTicket: hunkCount(40),
      },
      editor: { ...base.editor, hunks: [makeHunk("h-existing-pending", false)] },
      agentAutoPromptCooldownSec: seconds(0),
    };
    expect(effectiveAgentQueueCap(scaled)).toBe(5);
    const ticked = step(scaled, { type: "Tick", dt: seconds(0.2) });
    expect(ticked.events.some((e) => e.type === "HunkStreamed")).toBe(true);
    expect(ticked.state.editor.hunks.length).toBeGreaterThanOrEqual(2);
  });

  it("P0-2: caps bug_rate_reduction at 50% and pays juicy Eagle Eye cash bounty on catches", () => {
    const base = createInitialState(11);
    const maxedClearSpec: GameState = {
      ...base,
      model: { ...base.model, activeModelId: "quill-agent" },
      upgrades: { ...base.upgrades, skills: { clear_spec: 10 } },
    };
    expect(effectiveBugChance(maxedClearSpec)).toBeCloseTo(
      0.18 * (1 - DOPAMINE_TUNING.bugRateReductionCap),
    );
    expect(eagleEyeCatchBountyDollars(maxedClearSpec)).toBeGreaterThan(0);
  });

  it("P0-3: bigger hunks grant proportional hunk credit and expose stage selectors", () => {
    const base = postTutorialState(12);
    expect(effectiveHunkCredit(base)).toBe(1);
    const big: GameState = {
      ...base,
      upgrades: { ...base.upgrades, tools: { context_boost: 12 }, skills: { bigger_hunks: 4 } },
      sprint: { ...base.sprint, hunksRequiredForTicket: hunkCount(90) },
    };
    expect(effectiveHunkCredit(big)).toBe(2);
    expect([estimatedTotalHunksForTicket(big), estimatedHunksRemaining(big)]).toEqual([45, 45]);
    const stage = getActivePrStageSnapshot(big);
    expect([stage.hunkCredit, stage.estimatedHunksRemaining, stage.estimatedTotalHunks]).toEqual([
      2, 45, 45,
    ]);
  });

  it("P0-4: tracks Ship Streak combo (never resets on review), 10x Crit, One-Shot, and Clean Ship Jackpot", () => {
    expect([0, 5, 20, 40, 99].map(comboMultiplierForCount)).toEqual([1, 1.5, 3, 5, 5]);

    let sawCrit = false;
    let sawOneShot = false;
    for (let seed = 1; seed <= 400 && (!sawCrit || !sawOneShot); seed += 1) {
      const base = postTutorialState(seed);
      const s: GameState = {
        ...base,
        editor: { ...base.editor, comboCount: 4, hunks: [makeHunk(`h-${String(seed)}`)] },
      };
      const res = step(s, { type: "AcceptHunk", hunkId: `h-${String(seed)}` });
      expect(res.state.editor.comboCount).toBe(5);
      expect(effectiveComboMultiplier(res.state)).toBe(1.5);
      expect(res.state.stats.bestCombo).toBe(5);
      expect(
        res.events.some((e) => e.type === "ComboChanged" && !e.broken && e.multiplier === 1.5),
      ).toBe(true);
      if (res.events.some((e) => e.type === "HunkCritted")) sawCrit = true;
      if (res.events.some((e) => e.type === "OneShotLanded")) sawOneShot = true;
    }
    expect(sawCrit).toBe(true);
    expect(sawOneShot).toBe(true);

    // Clean review increments combo; review miss breaks combo
    const revBase = postTutorialState(99);
    const cleaned = step(
      {
        ...revBase,
        editor: {
          ...revBase.editor,
          comboCount: 10,
          hunks: [{ ...makeHunk("h-clean", false), status: "reviewing" }],
        },
      },
      { type: "ReviewMarkClean", hunkId: "h-clean" },
    );
    expect(cleaned.state.editor.comboCount).toBe(11);

    const missed = step(
      {
        ...revBase,
        editor: {
          ...revBase.editor,
          comboCount: 10,
          hunks: [{ ...makeHunk("h-miss", true), status: "reviewing" }],
        },
      },
      { type: "ReviewTapLine", hunkId: "h-miss", lineIndex: 0 },
    );
    expect(missed.state.editor.comboCount).toBe(0);
    expect(missed.events.some((e) => e.type === "ComboChanged" && e.broken)).toBe(true);

    // Clean Ship Jackpot triggers when shipping cleanly at combo >= 3.0x (comboCount >= 20)
    const shipBase = postTutorialState(77);
    const shipReady: GameState = {
      ...shipBase,
      editor: { ...shipBase.editor, comboCount: 25 },
      pipeline: { gitHistory: [], pullRequests: [makeDeployPr("pr-jackpot", "t-05-claims-table")] },
    };
    const shipped = step(shipReady, { type: "Tick", dt: seconds(0.2) });
    expect(shipped.events.some((e) => e.type === "ShipJackpot" && e.bonusDollars > 0)).toBe(true);
  });

  it("P0-5 & P0-6: flattened Act 2 tickets, Layoff Blitz, Resume Multiplier, Golden Prompt auto-accept & miss, and save round-trip", () => {
    expect(ACT2_LATE_TICKETS[0].hunksRequired).toBeLessThanOrEqual(550);
    expect(ACT2_LATE_TICKETS[ACT2_LATE_TICKETS.length - 1]?.hunksRequired).toBeLessThanOrEqual(900);
    expect(EVENTS_TUNING.goldenPrompt.bonusSecondsOfIncome).toBe(50);
    expect(EVENTS_TUNING.goldenPrompt.minBonusDollars).toBe(30);

    const base = createInitialState(50);
    const postHop: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      prestige: { lifetimeArr: arr(2_000_000), hops: 1, perks: ["signing_bonus"] },
    };
    expect(effectiveResumeMultiplier(postHop)).toBeGreaterThan(3);
    const t3 = getStoryTicketsForAct(3)[0];
    expect(t3).toBeDefined();
    if (t3 !== undefined) {
      expect(effectiveShipRewards(postHop, t3).arrGained).toBeGreaterThan(t3.baseArrReward * 3);
    }

    const gpBase = postTutorialState(51);
    const gpActive: GameState = {
      ...gpBase,
      editor: { ...gpBase.editor, hunks: [makeHunk("h-gp-auto", false)] },
      events: {
        ...gpBase.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-1",
          phase: "active",
          remainingSec: seconds(5),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };
    const gpTick = step(gpActive, { type: "Tick", dt: seconds(0.2) });
    expect(gpTick.events.some((e) => e.type === "HunkAccepted" && e.hunkId === "h-gp-auto")).toBe(
      true,
    );

    const gpDrifting: GameState = {
      ...gpActive,
      events: {
        ...gpActive.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-miss",
          phase: "drifting",
          remainingSec: seconds(0.1),
          durationSec: seconds(12),
          speedMultiplier: 5,
        },
      },
    };
    const missedGp = step(gpDrifting, { type: "Tick", dt: seconds(0.2) });
    expect(
      missedGp.events.some((e) => e.type === "GoldenPromptMissed" && e.eventId === "gp-miss"),
    ).toBe(true);

    const act2Ids = getStoryTicketsForAct(2).map((t) => t.id);
    const fillerId = makeFillerTicketId(1, 2);
    const blitzState: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      sprint: { ...base.sprint, shippedTicketIds: act2Ids.slice(0, 17) },
      events: { ...base.events, layoffBlitzRemainingSec: seconds(45) },
      story: { firedBeatIds: [], layoffsOccurred: true, layoffBlitzTicketsShipped: 2 },
      editor: { ...base.editor, comboCount: 15 },
      stats: { ...base.stats, bestCombo: 22 },
      pipeline: { gitHistory: [], pullRequests: [makeDeployPr("pr-blitz", fillerId)] },
    };
    expect(getTicketDef(fillerId).isFiller).toBe(true);
    const blitzShip = step(blitzState, { type: "Tick", dt: seconds(0.2) });
    expect(blitzShip.state.currencies.dollars).toBeGreaterThan(0);
    expect(blitzShip.state.story.layoffBlitzTicketsShipped).toBe(3);
    expect(blitzShip.state.jobHopOffer).not.toBeNull();
    expect(blitzShip.events.some((e) => e.type === "JobHopOffered")).toBe(true);
    expect(getDerivedStats(blitzShip.state).layoffBlitzRemainingSec).toBeCloseTo(44.8, 1);

    const parsed = parseSave(serializeSave(blitzShip.state, 1_765_930_000_000));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.state.editor.comboCount).toBe(15);
      expect(parsed.value.state.stats.bestCombo).toBe(22);
      expect(parsed.value.state.story.layoffBlitzTicketsShipped).toBe(3);
      expect(parsed.value.state.events.layoffBlitzRemainingSec).toBeCloseTo(44.8, 1);
    }
  });
});
