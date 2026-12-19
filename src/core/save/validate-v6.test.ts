import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createRng, createRngState, drawFrom } from "../rng";
import { createInitialState, createInitialV6State, SAVE_VERSION } from "../state";
import type { GameState } from "../state";
import { dollars, ratio, seconds, users } from "../units";
import { parseSave, serializeSave } from "./save-codec";
import { validateGameState } from "./validate-state";
import { validateV6Section } from "./validate-v6";

const FIXTURES_DIR = resolve(import.meta.dirname, "fixtures");

function loadFixtureJson(fileName: string): string {
  return readFileSync(resolve(FIXTURES_DIR, fileName), "utf8");
}

function buildPopulatedV6State(): GameState {
  const base = createInitialState(42);
  return {
    ...base,
    v6: {
      stance: "ultra",
      vibe: {
        pending: {
          prId: "pr-7",
          outcome: "win",
          odds: { win: ratio(0.7), warn: ratio(0.22), fire: ratio(0.08) },
          multiplier: 3,
          revealAtSec: seconds(121.2),
        },
        rolledPrIds: ["pr-1", "pr-2", "pr-7"],
        winStreak: 2,
        lastOutcome: "warn",
        lastCaption: "Works on my machine",
        lastPrId: "pr-2",
      },
      quirks: {
        critPrimed: true,
        bubbleTappedForStall: true,
        mergeLordChain: 2,
        mergeLordRemainingSec: seconds(30),
        necromancerCount: 4,
        bubblesTapped: 7,
        lastWanderAtSec: seconds(95),
      },
      surge: {
        active: {
          id: "surge-3",
          kind: "front_page",
          remainingSec: seconds(28),
          durationSec: seconds(45),
          autoscaleLevel: 2,
          lastAutoscaleAtSec: seconds(115),
          choice: null,
          roastSeq: 5,
          roastClockSec: seconds(1.5),
          usersGained: users(420),
          dollarsGained: dollars(1200),
        },
        nextEligibleAtSec: seconds(360),
        count: 3,
      },
      debt: { level01: ratio(0.65), rewriteStacks: 2, rewriteAnnounced: false },
      rewrite: {
        remainingSec: seconds(19),
        durationSec: seconds(30),
        blocks: [
          { index: 0, label: "legacy.js", rustLabel: "auth.rs", hitsLeft: 0, maxHits: 2 },
          { index: 1, label: "old.js", rustLabel: "billing.rs", hitsLeft: 2, maxHits: 3 },
        ],
        smashed: 1,
        target: 2,
      },
      stickers: {
        owned: ["ten-x-engineer", "merged-on-friday"],
        unseen: ["merged-on-friday"],
      },
      autopilot: {
        phase: "running",
        remainingSec: seconds(41),
        durationSec: seconds(60),
        ticketsShipped: 3,
        dollarsEarned: dollars(8400),
        bugsShipped: 1,
        lastOutcome: null,
      },
      riskPolicy: "yolo",
      stats: {
        crits: 12,
        oneShots: 2,
        jackpots: 3,
        bestJackpot: 10,
        vibeWins: 4,
        vibeWarns: 1,
        vibeFires: 1,
        surges: 3,
        rewrites: 2,
        goldenMissed: 1,
      },
    },
  };
}

describe("V6 save validation, backward compatibility, and RNG isolation", () => {
  it("keeps SAVE_VERSION at 4 and hydrates legacy v1/v2 fixtures with default v6 state", () => {
    expect(SAVE_VERSION).toBe(4);
    for (const file of ["v1-save.json", "v2-save.json"]) {
      const parsed = parseSave(loadFixtureJson(file));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.value.state.v6).toEqual(createInitialV6State());
    }
  });

  it("round-trips a fully populated state.v6 through serializeSave and parseSave", () => {
    const populated = buildPopulatedV6State();
    const json = serializeSave(populated, 1_700_000_000_000);
    const parsed = parseSave(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.state.v6).toEqual(populated.v6);
  });

  it("never fails save load on missing, garbled, or fuzzed v6 payloads and clamps fields", () => {
    const base = createInitialState(77);
    const junkPayloads: readonly unknown[] = [
      undefined,
      null,
      42,
      "corrupt",
      [],
      {
        stance: "invalid_stance",
        vibe: {
          pending: { prId: 999, outcome: "bogus" },
          rolledPrIds: Array.from({ length: 40 }, (_, i) => `pr-${String(i)}`),
          winStreak: -5,
          lastOutcome: "unknown",
        },
        quirks: {
          critPrimed: "yes",
          mergeLordChain: 99,
          mergeLordRemainingSec: 9999,
          necromancerCount: Number.NaN,
          bubblesTapped: -2,
          lastWanderAtSec: "never",
        },
        surge: { active: { id: "s1", kind: "unknown" }, nextEligibleAtSec: -10, count: "bad" },
        debt: { level01: 4.5, rewriteStacks: 99, rewriteAnnounced: 1 },
        rewrite: { remainingSec: 0, durationSec: 30, blocks: [{ label: "a.js" }] },
        stickers: {
          owned: ["ten-x-engineer", "bogus-id", 123, "ten-x-engineer"],
          unseen: ["bogus-id", "ten-x-engineer", "merged-on-friday"],
        },
        autopilot: { phase: "running", remainingSec: 0, durationSec: 60, ticketsShipped: -1 },
        riskPolicy: "extreme",
        stats: { crits: -10, bestJackpot: Number.POSITIVE_INFINITY },
      },
    ];

    for (const v6Junk of junkPayloads) {
      const res = validateGameState({ ...base, v6: v6Junk });
      expect(res.ok).toBe(true);
    }

    const sanitized = validateV6Section(junkPayloads[5], createInitialV6State());
    expect(sanitized.stance).toBe("standard");
    expect(sanitized.vibe.rolledPrIds).toHaveLength(24);
    expect(sanitized.vibe.winStreak).toBe(0);
    expect(sanitized.quirks.mergeLordChain).toBe(3);
    expect(sanitized.debt.level01).toBe(1);
    expect(sanitized.debt.rewriteStacks).toBe(3);
    expect(sanitized.rewrite).toBeNull();
    expect(sanitized.stickers.owned).toEqual(["ten-x-engineer"]);
    expect(sanitized.stickers.unseen).toEqual(["ten-x-engineer"]);
    expect(sanitized.autopilot.phase).toBe("done");
    expect(sanitized.riskPolicy).toBe("balanced");
    expect(sanitized.stats.crits).toBe(0);
  });

  it("isolates the dedicated v6 RNG stream so v6 draws never shift legacy streams", () => {
    const root = createRngState(2026);
    const baselineEditor = drawFrom(root, "editor", (r) => r.nextFloat()).value;
    const baselineDopamine = drawFrom(root, "dopamine", (r) => r.nextFloat()).value;

    let withV6Draws = root;
    for (let i = 0; i < 25; i += 1) {
      withV6Draws = drawFrom(withV6Draws, "v6", (r) => r.nextFloat()).rngState;
    }

    expect(withV6Draws.streams.v6).toBe(25);
    expect(drawFrom(withV6Draws, "editor", (r) => r.nextFloat()).value).toBe(baselineEditor);
    expect(drawFrom(withV6Draws, "dopamine", (r) => r.nextFloat()).value).toBe(baselineDopamine);
    expect(createRng(root).fork("v6").nextFloat().value).toBe(
      drawFrom(root, "v6", (r) => r.nextFloat()).value,
    );
  });
});
