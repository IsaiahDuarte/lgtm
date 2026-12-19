import { describe, expect, it } from "vitest";
import type { ActiveBossState, IncidentState } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { seconds } from "../core/units";
import { RESULT_DOCK, takeoverDock } from "./takeover-actions";

const base = createInitialState(3);
const none = { selectedPerkId: null };

const boss: ActiveBossState = {
  bossId: "act3_the_pr",
  act: 3,
  minigameKind: "the_pr_finale",
  startedAtSec: seconds(0),
  remainingSec: seconds(60),
  durationSec: seconds(60),
  stage: 1,
  totalStages: 3,
  progress: 0,
  target: 10,
  awaitFinaleChoice: true,
};

function incident(phase: IncidentState["phase"]): GameState {
  const active: IncidentState = {
    kind: "incident",
    id: "inc-1",
    bugId: "bug-1",
    ticketId: "t-01-blue-button",
    bugType: "null_check",
    severity: "minor",
    errorCode: "ERR_NULL_DEREF",
    startedAtSec: seconds(0),
    elapsedSec: seconds(3),
    logLines: [],
    matchedCount: 1,
    requiredMatches: 3,
    phase,
  };
  return { ...base, events: { ...base.events, activeEvent: active } };
}

describe("takeoverDock", () => {
  it("keeps the dock to one status line while the player triages the log", () => {
    const spec = takeoverDock(incident("triage"), "incident", none);
    expect(spec.actions).toEqual([]);
    expect(spec.status).toBe("Tap the log lines behind the outage");
  });

  it("turns the dock into Rollback (Space) vs Hotfix once the cause is found", () => {
    const spec = takeoverDock(incident("choose_resolution"), "incident", none);
    expect(spec.actions.map((item) => [item.label, item.sub, item.tone, item.key])).toEqual([
      ["Rollback", "Safe · 60s", "approve", "Space"],
      ["Hotfix", "Fast · risky", "neutral", "H"],
    ]);
    expect(spec.actions[1]?.effect).toEqual({
      kind: "command",
      command: { type: "IncidentChooseResolution", resolution: "hotfix" },
    });
  });

  it("makes the finale the dock's own LGTM (approve, Space) and Review (R) verbs", () => {
    const spec = takeoverDock({ ...base, boss }, "finale", none);
    expect(spec.actions.map((item) => [item.label, item.sub, item.tone, item.key])).toEqual([
      ["LGTM", "Ship all 10,482", "approve", "Space"],
      ["Review", "Read the monster diff", "neutral", "R"],
    ]);
  });

  it("offers Keep Ours / Keep Theirs with matching ours/theirs tones (no Space default)", () => {
    const mergeConflict = {
      id: "mc",
      laneA: 0,
      laneB: 1,
      filePath: "a.ts",
      oursSnippet: "a",
      theirsSnippet: "b",
      correctSide: "theirs",
      createdAtSec: seconds(0),
      remainingSec: seconds(9),
      durationSec: seconds(10),
    } as const;
    const spec = takeoverDock({ ...base, mergeConflict }, "conflict", none);
    expect(spec.actions.map((item) => [item.label, item.tone, item.key])).toEqual([
      ["Keep Ours", "ours", "1"],
      ["Keep Theirs", "theirs", "2"],
    ]);
  });

  it("needs a picked perk before Accept Offer, and Stay is always there (Esc)", () => {
    const blocked = takeoverDock(base, "jobhop", none);
    expect(blocked.actions[0]?.disabled).toBe(true);
    expect(blocked.actions[1]).toMatchObject({
      label: "Stay",
      key: "Escape",
      effect: { kind: "stay" },
    });
    const ready = takeoverDock(base, "jobhop", { selectedPerkId: "signing_bonus" });
    expect(ready.actions[0]).toMatchObject({ disabled: false, sub: "Join Sprout · Signing Bonus" });
  });

  it("leaves The Audit's work in the code (status only) and gives other bosses one big action", () => {
    const lines = [
      { index: 0, code: "a", isSecret: true, scrubbed: true },
      { index: 1, code: "b", isSecret: true, scrubbed: false },
    ];
    const audit = takeoverDock(
      { ...base, boss: { ...boss, secretLines: lines, target: 2 } },
      "audit",
      none,
    );
    expect(audit.actions).toEqual([]);
    expect(audit.status).toContain("1 secret left");
    const demo = { ...boss, minigameKind: "live_demo_sprint", awaitFinaleChoice: false } as const;
    const plain = takeoverDock({ ...base, boss: demo }, "boss", none);
    expect(plain.actions.map((item) => item.label)).toEqual(["Ship a live feature"]);
    expect(RESULT_DOCK.actions[0]?.effect).toEqual({ kind: "close-result" });
  });

  it("targets the lowest-index unsmashed block during The Rewrite", () => {
    const rewrite = {
      remainingSec: seconds(20),
      durationSec: seconds(30),
      blocks: [
        { index: 0, label: "a.js", rustLabel: "auth.rs", hitsLeft: 0, maxHits: 2 },
        { index: 1, label: "b.js", rustLabel: "billing.rs", hitsLeft: 2, maxHits: 2 },
      ],
      smashed: 1,
      target: 8,
    };
    const spec = takeoverDock({ ...base, v6: { ...base.v6, rewrite } }, "rewrite", none);
    expect(spec.actions).toHaveLength(1);
    expect(spec.actions[0]).toMatchObject({
      label: "Smash next",
      sub: "Smashed 1/8",
      key: "Space",
      disabled: false,
      effect: { kind: "command", command: { type: "SmashRewriteBlock", blockIndex: 1 } },
    });
  });
});
