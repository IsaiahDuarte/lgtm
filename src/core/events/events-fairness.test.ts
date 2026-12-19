import { describe, expect, it } from "vitest";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { EVENTS_TUNING } from "../content/events";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, seconds, users } from "../units";
import { tickEvents } from "./events";
import { effectiveIncidentCooldownSec } from "./incidents";

function makeDriftingGoldenState(seed: number): GameState {
  const base = createInitialState(seed);
  return {
    ...base,
    stats: { ...base.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
    events: {
      ...base.events,
      activeEvent: {
        kind: "golden_prompt",
        id: "gp-fairness",
        phase: "drifting",
        remainingSec: EVENTS_TUNING.goldenPrompt.driftDurationSec,
        durationSec: EVENTS_TUNING.goldenPrompt.driftDurationSec,
        speedMultiplier: EVENTS_TUNING.goldenPrompt.speedMultiplier,
      },
    },
  };
}

describe("Golden Prompt fairness and Act 3 / YOLO incident cooldown", () => {
  it("gives drifting Golden Prompts an 18s window before expiring", () => {
    expect(EVENTS_TUNING.goldenPrompt.driftDurationSec).toBe(seconds(18));
    const drifting = makeDriftingGoldenState(10);

    const after15 = step(drifting, { type: "Tick", dt: seconds(15) });
    expect(after15.state.events.activeEvent?.kind).toBe("golden_prompt");
    if (after15.state.events.activeEvent?.kind === "golden_prompt") {
      expect(after15.state.events.activeEvent.remainingSec).toBe(seconds(3));
    }

    const expired = step(after15.state, { type: "Tick", dt: seconds(3) });
    expect(expired.state.events.activeEvent).toBeNull();
    expect(expired.events.some((ev) => ev.type === "GoldenPromptMissed")).toBe(true);
  });

  it("pauses Golden Prompt drift countdown while boss, mergeConflict, or rewrite takeover is active", () => {
    const drifting = makeDriftingGoldenState(11);

    const duringBoss: GameState = {
      ...drifting,
      boss: {
        bossId: "act2_the_audit",
        act: 2,
        minigameKind: "audit_secret_hunt",
        startedAtSec: seconds(0),
        remainingSec: seconds(45),
        durationSec: seconds(45),
        stage: 1,
        totalStages: 5,
        progress: 0,
        target: 5,
        awaitFinaleChoice: false,
      },
    };
    const tickedBoss = step(duringBoss, { type: "Tick", dt: seconds(10) });
    expect(tickedBoss.state.events.activeEvent?.kind).toBe("golden_prompt");
    if (tickedBoss.state.events.activeEvent?.kind === "golden_prompt") {
      expect(tickedBoss.state.events.activeEvent.remainingSec).toBe(seconds(18));
    }

    const duringConflict: GameState = {
      ...drifting,
      mergeConflict: {
        id: "mc-1",
        laneA: 0,
        laneB: 1,
        filePath: "src/app.ts",
        oursSnippet: "return ok;",
        theirsSnippet: "return err;",
        correctSide: "ours",
        createdAtSec: seconds(0),
        remainingSec: seconds(15),
        durationSec: seconds(15),
      },
    };
    const tickedConflict = step(duringConflict, { type: "Tick", dt: seconds(10) });
    expect(tickedConflict.state.events.activeEvent?.kind).toBe("golden_prompt");
    if (tickedConflict.state.events.activeEvent?.kind === "golden_prompt") {
      expect(tickedConflict.state.events.activeEvent.remainingSec).toBe(seconds(18));
    }

    const duringRewrite: GameState = {
      ...drifting,
      v6: {
        ...drifting.v6,
        rewrite: {
          remainingSec: seconds(20),
          durationSec: seconds(20),
          smashed: 0,
          target: 5,
          blocks: [
            { index: 0, label: "legacy.ts", rustLabel: "legacy.rs", hitsLeft: 1, maxHits: 1 },
          ],
        },
      },
    };
    const tickedRewriteStep = step(duringRewrite, { type: "Tick", dt: seconds(10) });
    expect(tickedRewriteStep.state.events.activeEvent?.kind).toBe("golden_prompt");
    if (tickedRewriteStep.state.events.activeEvent?.kind === "golden_prompt") {
      expect(tickedRewriteStep.state.events.activeEvent.remainingSec).toBe(seconds(18));
    }
    const tickedRewriteDirect = tickEvents(duringRewrite, seconds(10));
    if (tickedRewriteDirect.state.events.activeEvent?.kind === "golden_prompt") {
      expect(tickedRewriteDirect.state.events.activeEvent.remainingSec).toBe(seconds(18));
    }
  });

  it("enforces tuned YOLO cooldown in Act 2 and >= 75s cooldown floor in Act 3", () => {
    const base = createInitialState(12);
    const act2Yolo: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid", elapsedSec: seconds(100) },
      upgrades: { ...base.upgrades, toggles: { yoloMode: true, fridayDeploys: false } },
    };
    const act3Yolo: GameState = {
      ...act2Yolo,
      clock: { ...act2Yolo.clock, act: 3, careerLevel: "senior", elapsedSec: seconds(160) },
      product: { ...act2Yolo.product, users: users(50000), arr: arr(2_000_000) },
      stats: { ...act2Yolo.stats, ticketsShipped: 25, careerTicketsShipped: 25 },
      events: {
        ...act2Yolo.events,
        nextGoldenPromptAtSec: seconds(9999),
        lastIncidentAtSec: seconds(100),
      },
      prod: {
        ...act2Yolo.prod,
        latentBugs: [
          {
            id: "lb-act3",
            bugType: "hardcoded_secret",
            severity: "critical",
            ticketId: "t3-01-landing-page",
            introducedAtSec: seconds(10),
          },
        ],
      },
    };

    expect(effectiveIncidentCooldownSec(act2Yolo)).toBeCloseTo(
      EVENTS_TUNING.incident.minCooldownSec / ACT23_TUNING.yolo.incidentCooldownDivisor,
      5,
    );
    expect(effectiveIncidentCooldownSec(act3Yolo)).toBeGreaterThanOrEqual(75);

    // At elapsedSec=160 and lastIncidentAtSec=100 (60s elapsed), Act 3 YOLO must still be on cooldown.
    const blocked = step(act3Yolo, { type: "Tick", dt: seconds(5) });
    expect(blocked.state.events.pendingWarning).toBeNull();
  });
});
