import { describe, expect, it } from "vitest";
import { V1_ACHIEVEMENTS } from "../core/content/act23/achievements";
import type { ActiveBossState, EndingState, MergeConflictState } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { seconds } from "../core/units";
import {
  achievementCountText,
  achievementRows,
  overlayModel,
  pickOverlay,
  trophiesVisible,
} from "./v1-model";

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

const ending: EndingState = {
  chosenEndingId: "ending_lgtm_chaos",
  unlockedEndingIds: ["ending_lgtm_chaos"],
  endlessUnlocked: true,
  endlessActive: false,
  reachedAtSec: seconds(100),
};

describe("pickOverlay", () => {
  it("shows nothing at second 0 unless Trophies is requested", () => {
    expect(pickOverlay(base, false)).toBeNull();
    expect(pickOverlay(base, true)).toBe("trophies");
    expect(trophiesVisible(base)).toBe(false);
  });

  it("orders conflict > finale > boss > job hop > trophies", () => {
    const offer = { fromAct: 2, toAct: 3, perkChoices: [], offeredAtSec: seconds(0) } as const;
    const withOffer: GameState = { ...base, jobHopOffer: offer };
    expect(pickOverlay(withOffer, true)).toBe("jobhop");
    expect(pickOverlay({ ...withOffer, boss }, true)).toBe("boss");
    const finale = { ...withOffer, boss: { ...boss, awaitFinaleChoice: true } };
    expect(pickOverlay(finale, true)).toBe("finale");
    expect(pickOverlay({ ...finale, mergeConflict: conflict }, true)).toBe("conflict");
  });
});

describe("overlayModel", () => {
  it("describes a boss stage, timer, progress and its one action", () => {
    const model = overlayModel({ ...base, boss }, "boss");
    expect(model?.title).toBe("The Audit");
    expect(model?.chip).toBe("Stage 1/3 · 0:42");
    expect(model?.ratio).toBeCloseTo(0.4);
    expect(model?.meterText).toBe("4 / 10");
    expect(model?.choices).toEqual([
      { label: "Scrub a secret", detail: "", command: { type: "TriggerBossAction" } },
    ]);
    expect(overlayModel(base, "boss")).toBeNull();
  });

  it("describes a merge conflict countdown with ours vs theirs", () => {
    const model = overlayModel({ ...base, mergeConflict: conflict }, "conflict");
    expect(model?.sub).toMatch(/Lane 1 and Lane 3 both edited src\/claims\.ts/);
    expect(model?.ratio).toBeCloseTo(0.5);
    expect(model?.meterText).toBe("0:05 left");
    expect(model?.choices.map((choice) => choice.detail)).toEqual(["return a;", "return b;"]);
    expect(model?.choices[1]?.command).toEqual({ type: "ResolveMergeConflict", choice: "theirs" });
  });

  it("offers three job-hop perks and lists what carries over", () => {
    const model = overlayModel(base, "jobhop");
    expect(model?.choices.map((choice) => choice.command)).toEqual([
      { type: "JobHop", perkId: "signing_bonus" },
      { type: "JobHop", perkId: "bring_your_dotfiles" },
      { type: "JobHop", perkId: "senior_title" },
    ]);
    expect(model?.note).toMatch(/Skills, Practices, XP, Lessons, Achievements and lifetime ARR/);
    expect(model?.ratio).toBeNull();
    expect(overlayModel(base, "trophies")?.title).toBe("Trophies");
  });

  it("marks finale choices already seen", () => {
    const labels = (state: GameState): readonly string[] =>
      overlayModel(state, "finale")?.choices.map((choice) => choice.label) ?? [];
    expect(labels(base)).toEqual(["LGTM: ship all 10,482 files", "Review it"]);
    expect(labels({ ...base, ending })).toEqual([
      "LGTM: ship all 10,482 files (seen)",
      "Review it",
    ]);
  });
});

describe("endings and trophies", () => {
  it("summarises the reached ending and its follow-ups", () => {
    const model = overlayModel({ ...base, ending }, "trophies");
    expect(model?.note).toBe("Ending 1/2 unlocked");
    expect(model?.choices.map((choice) => choice.command.type)).toContain("EnterEndlessMode");
    expect(overlayModel(base, "trophies")?.choices).toEqual([]);
    expect(trophiesVisible({ ...base, ending })).toBe(true);
  });

  it("lists all achievements, unlocked first, secrets masked", () => {
    const first = V1_ACHIEVEMENTS[V1_ACHIEVEMENTS.length - 1]?.id ?? "";
    const state: GameState = { ...base, achievements: [first] };
    const rows = achievementRows(state);
    expect(rows).toHaveLength(V1_ACHIEVEMENTS.length);
    expect(rows[0]?.id).toBe(first);
    expect(rows[0]?.unlocked).toBe(true);
    const secret = rows.find((row) => !row.unlocked && row.title === "Secret achievement");
    expect(secret).toBeDefined();
    expect(achievementCountText(state)).toBe(`1 / ${String(V1_ACHIEVEMENTS.length)} unlocked`);
    expect(trophiesVisible(state)).toBe(true);
  });
});
