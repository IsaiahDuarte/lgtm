import { describe, expect, it } from "vitest";
import type { ActiveBossState, IncidentState, MergeConflictState } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { seconds } from "../core/units";
import {
  incidentTitle,
  minigameEyebrow,
  mttrWindow,
  pickTakeover,
  takeoverBand,
} from "./takeover-model";

const base = createInitialState(7);

const boss: ActiveBossState = {
  bossId: "act2_the_audit",
  act: 2,
  minigameKind: "audit_secret_hunt",
  startedAtSec: seconds(0),
  remainingSec: seconds(42),
  durationSec: seconds(60),
  stage: 1,
  totalStages: 3,
  progress: 4,
  target: 10,
  awaitFinaleChoice: false,
};

const conflict: MergeConflictState = {
  id: "mc-1",
  laneA: 0,
  laneB: 2,
  filePath: "src/claims.ts",
  oursSnippet: "return a;",
  theirsSnippet: "return b;",
  correctSide: "ours",
  createdAtSec: seconds(0),
  remainingSec: seconds(5),
  durationSec: seconds(10),
};

const incident: IncidentState = {
  kind: "incident",
  id: "inc-1",
  bugId: "bug-1",
  ticketId: "t-01-blue-button",
  bugType: "null_check",
  severity: "major",
  errorCode: "ERR_NULL_DEREF",
  startedAtSec: seconds(0),
  elapsedSec: seconds(6),
  logLines: [],
  matchedCount: 0,
  requiredMatches: 3,
  phase: "triage",
};

const offer = { fromAct: 2, toAct: 3, perkChoices: [], offeredAtSec: seconds(0) } as const;

function withIncident(state: GameState): GameState {
  return { ...state, events: { ...state.events, activeEvent: incident } };
}

describe("pickTakeover", () => {
  it("shows nothing at second 0", () => {
    expect(pickTakeover(base, false)).toBeNull();
  });

  it("orders conflict > finale > boss > incident > job hop", () => {
    const all: GameState = {
      ...withIncident(base),
      mergeConflict: conflict,
      boss: { ...boss, awaitFinaleChoice: true },
      jobHopOffer: offer,
    };
    expect(pickTakeover(all, false)).toBe("conflict");
    expect(pickTakeover({ ...all, mergeConflict: null }, false)).toBe("finale");
    const plainBoss = { ...all, mergeConflict: null, boss: { ...boss, bossId: "act2_demo" } };
    expect(pickTakeover(plainBoss, false)).toBe("boss");
    expect(pickTakeover({ ...plainBoss, boss: null }, false)).toBe("incident");
    expect(pickTakeover({ ...base, jobHopOffer: offer }, false)).toBe("jobhop");
  });

  it("routes The Audit (secret lines) to its own takeover and honours Stay on the offer", () => {
    const secretLines = [{ index: 0, code: "x", isSecret: false, scrubbed: false }];
    expect(pickTakeover({ ...base, boss: { ...boss, secretLines } }, false)).toBe("audit");
    expect(pickTakeover({ ...base, jobHopOffer: offer }, true)).toBeNull();
  });

  it("prioritizes The Rewrite above boss/incident and defers Era 3 conflicts for 6s unless opened", () => {
    const rewrite = {
      remainingSec: seconds(21),
      durationSec: seconds(30),
      blocks: [{ index: 0, label: "legacy.js", rustLabel: "auth.rs", hitsLeft: 2, maxHits: 2 }],
      smashed: 0,
      target: 8,
    };
    const withRewrite: GameState = {
      ...withIncident(base),
      boss,
      v6: { ...base.v6, rewrite },
    };
    expect(pickTakeover(withRewrite, false)).toBe("rewrite");
    expect(takeoverBand(withRewrite, "rewrite")).toMatchObject({
      bandClass: "band-rewrite",
      iconId: "rewrite",
      timer: "0:21",
    });

    const freshConflict = { ...conflict, remainingSec: seconds(8), durationSec: seconds(10) };
    const era3: GameState = {
      ...base,
      clock: { ...base.clock, act: 3 },
      mergeConflict: freshConflict,
    };
    expect(pickTakeover(era3, false, null)).toBeNull();
    expect(pickTakeover(era3, false, freshConflict.id)).toBe("conflict");
    const staleConflict = { ...conflict, remainingSec: seconds(3), durationSec: seconds(10) };
    expect(pickTakeover({ ...era3, mergeConflict: staleConflict }, false, null)).toBe("conflict");
  });
});

describe("takeoverBand", () => {
  it("titles the incident SEV-n · Prod incident with a live MTTR tier bar", () => {
    expect(incidentTitle("critical")).toBe("SEV-1 · Prod incident");
    const band = takeoverBand(withIncident(base), "incident");
    expect(band?.title).toBe("SEV-2 · Prod incident");
    expect(band?.bandClass).toBe("band-incident");
    expect(band?.iconId).toBe("incident-siren");
    expect(band?.timer).toBe("0:06");
    expect(band?.timerCaption).toBe("S-tier");
    expect(band?.ratio).toBeCloseTo(0.5);
  });

  it("shows the S-tier target before the first tap instead of 0:00 and snaps near-full countdowns to 1", () => {
    const freshIncident: GameState = {
      ...base,
      events: {
        ...base.events,
        activeEvent: { ...incident, elapsedSec: seconds(0) },
      },
    };
    const band = takeoverBand(freshIncident, "incident");
    expect(band?.timerCaption).toBe("S");
    expect(band?.timer).toBe("≤ 0:12");
    expect(band?.ratio).toBe(1);

    const almostFull = { ...conflict, remainingSec: seconds(59.6), durationSec: seconds(60) };
    expect(takeoverBand({ ...base, mergeConflict: almostFull }, "conflict")?.ratio).toBe(1);
  });

  it("drains the MTTR window tier by tier and bottoms out at C", () => {
    expect(mttrWindow(0)).toEqual({ tier: "S", ratio: 1 });
    expect(mttrWindow(16).tier).toBe("A");
    expect(mttrWindow(99)).toEqual({ tier: "C", ratio: 0 });
  });

  it("gives bosses, The Audit, conflicts and the finale their own band + countdown", () => {
    const audit = takeoverBand({ ...base, boss }, "audit");
    expect(audit?.iconId).toBe("boss-audit");
    expect(audit?.bandClass).toBe("band-boss");
    expect(audit?.title).toBe("Boss · The Audit");
    expect(audit?.ratio).toBeCloseTo(0.7);
    expect(takeoverBand({ ...base, mergeConflict: conflict }, "conflict")?.timer).toBe("0:05");
    const finale = takeoverBand({ ...base, boss }, "finale");
    expect(finale?.bandClass).toBe("band-finale");
    expect(finale?.ratio).toBeNull();
    expect(takeoverBand(base, "jobhop")?.iconId).toBe("job-hop-offer");
    expect(takeoverBand(base, "boss")).toBeNull();
  });
});

describe("minigameEyebrow", () => {
  it("labels every real minigame as Work paused without repeating the title, and leaves offers unlabeled", () => {
    expect(minigameEyebrow("incident")).toBe("Work paused");
    expect(minigameEyebrow("boss")).toBe("Work paused");
    expect(minigameEyebrow("audit")).toBe("Work paused");
    expect(minigameEyebrow("conflict")).toBe("Work paused");
    expect(minigameEyebrow("rewrite")).toBe("Work paused");
    expect(minigameEyebrow("finale")).toBe("Work paused");
    expect(minigameEyebrow("jobhop")).toBeNull();
    expect(minigameEyebrow("result")).toBeNull();
  });
});
