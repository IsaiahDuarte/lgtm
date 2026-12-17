/**
 * Pure, DOM-free presentation model for the Acts 2-3 overlays (one shared `<dialog>`): Swarm merge
 * conflicts, Act bosses, The PR finale choice, the Sprout job-hop offer, and the Trophies view
 * (ending + 30 achievements). Everything here derives from GameState, so it runs in Vitest (node).
 */
import { V1_ACHIEVEMENTS, getAchievement } from "../core/content/act23/achievements";
import { GAME_ENDINGS, JOB_HOP_PERKS, getActBoss } from "../core/content/act23/bosses-endings";
import type { Command } from "../core/commands";
import type {
  ActiveBossState,
  BossMinigameKind,
  GameEndingId,
  MergeConflictSide,
  MergeConflictState,
} from "../core/domain-types";
import { getAvailableBossIds } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { formatCountdown, formatNumber } from "./format";

/** Which overlay is up; blocking kinds cannot be dismissed with Esc. */
export type OverlayKind = "conflict" | "finale" | "boss" | "jobhop" | "trophies";

/** Kinds that need a decision before play continues. */
export const BLOCKING_OVERLAYS: ReadonlySet<OverlayKind> = new Set([
  "conflict",
  "finale",
  "boss",
  "jobhop",
]);

export const THE_PR_ID = "act3_the_pr";

/** The one big button per boss minigame (Space / Enter also press it). */
export const BOSS_ACTIONS: Readonly<Record<BossMinigameKind, string>> = {
  live_demo_sprint: "Ship a live feature",
  merge_conflict_gauntlet: "Resolve a conflict",
  audit_secret_hunt: "Scrub a secret",
  multi_stage_sev1: "Fix the next failure",
  launch_day_traffic: "Scale up a server",
  the_pr_finale: "Review the next file",
};

/** What a job hop keeps (spec-v1.md §7); everything else starts fresh at Sprout. */
export const CARRY_OVER = "Skills, Practices, XP, Lessons, Achievements and lifetime ARR";

/** Highest-priority overlay for this state; `requested` is the player-opened Trophies view. */
export function pickOverlay(state: GameState, requested: boolean): OverlayKind | null {
  if (state.mergeConflict !== null) return "conflict";
  if (state.boss?.awaitFinaleChoice) return "finale";
  if (state.boss !== null) return "boss";
  if (state.jobHopOffer !== null) return "jobhop";
  return requested ? "trophies" : null;
}

/** The quiet Trophies button appears only after the first achievement (or an ending). */
export function trophiesVisible(state: GameState): boolean {
  return state.achievements.length > 0 || state.ending !== null;
}

/** One tappable decision in the shared dialog (a boss has exactly one: its big action). */
export interface Choice {
  readonly label: string;
  readonly detail: string;
  readonly command: Command;
}

/** Everything a decision overlay shows; `ratio === null` hides the meter row. */
export interface OverlayModel {
  readonly title: string;
  readonly sub: string;
  readonly chip: string;
  readonly ratio: number | null;
  readonly meterText: string;
  readonly choices: readonly Choice[];
  readonly note: string;
}

const BLANK = { chip: "", ratio: null, meterText: "", note: "" } as const;

function clampRatio(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function bossOverlay(boss: ActiveBossState): OverlayModel {
  const def = getActBoss(boss.bossId);
  const command: Command = { type: "TriggerBossAction" };
  return {
    title: def?.name ?? "Boss",
    sub: def?.subtitle ?? "",
    chip: `Stage ${String(boss.stage)}/${String(boss.totalStages)} · ${formatCountdown(boss.remainingSec)}`,
    ratio: clampRatio(boss.progress / boss.target),
    meterText: `${formatNumber(boss.progress)} / ${formatNumber(boss.target)}`,
    choices: [{ label: BOSS_ACTIONS[boss.minigameKind], detail: "", command }],
    note: "",
  };
}

function conflictOverlay(conflict: MergeConflictState): OverlayModel {
  const lanes = `Lane ${String(conflict.laneA + 1)} and Lane ${String(conflict.laneB + 1)}`;
  const side = (choice: MergeConflictSide, detail: string): Choice => ({
    label: `Keep ${choice}`,
    detail,
    command: { type: "ResolveMergeConflict", choice },
  });
  return {
    title: "Merge conflict",
    sub: `${lanes} both edited ${conflict.filePath}. Keep the version that looks right.`,
    chip: formatCountdown(conflict.remainingSec),
    ratio: clampRatio(conflict.remainingSec / conflict.durationSec),
    meterText: `${formatCountdown(conflict.remainingSec)} left`,
    choices: [side("ours", conflict.oursSnippet), side("theirs", conflict.theirsSnippet)],
    note: "",
  };
}

function finaleOverlay(state: GameState): OverlayModel {
  const seen = state.ending?.unlockedEndingIds ?? [];
  const mark = (id: GameEndingId): string => (seen.includes(id) ? " (seen)" : "");
  return {
    ...BLANK,
    title: "The PR: 10,482 files changed",
    sub: "Quill Swarm opened one pull request for the whole launch. Your call.",
    choices: [
      {
        label: `LGTM: ship all 10,482 files${mark("ending_lgtm_chaos")}`,
        detail: "Approve without reading. What could go wrong?",
        command: { type: "ChooseFinaleEnding", choice: "lgtm" },
      },
      {
        label: `Review it${mark("ending_review_true")}`,
        detail: "Scroll the monster diff and catch the Swarm's bugs live.",
        command: { type: "ChooseFinaleEnding", choice: "review" },
      },
    ],
  };
}

const JOB_HOP: OverlayModel = {
  ...BLANK,
  title: "Sprout wants you",
  sub: "Priya started Sprout, a houseplant care app, and wants you on board. Pick one perk.",
  choices: JOB_HOP_PERKS.map((perk) => ({
    label: perk.name,
    detail: `${perk.summary} ${perk.flavorLine}`,
    command: { type: "JobHop", perkId: perk.id },
  })),
  note: `You keep your ${CARRY_OVER}. Tools and $ start fresh.`,
};

/** The reached ending's follow-ups: Endless Mode, and replaying The PR for the other ending. */
function endingChoices(state: GameState, unlocked: number): Choice[] {
  const choices: Choice[] = [];
  if (state.ending?.endlessUnlocked && !state.ending.endlessActive) {
    const command: Command = { type: "EnterEndlessMode" };
    choices.push({
      label: "Enter Endless Mode",
      detail: "Keep shipping. No finish line.",
      command,
    });
  }
  if (unlocked < GAME_ENDINGS.length && getAvailableBossIds(state).includes(THE_PR_ID)) {
    const command: Command = { type: "StartBoss", bossId: THE_PR_ID };
    choices.push({ label: "Replay The PR", detail: "Make the other call.", command });
  }
  return choices;
}

/** Trophies: the reached ending (if any) with its follow-ups; the list itself is `achievementRows`. */
function trophiesOverlay(state: GameState): OverlayModel {
  const base = { ...BLANK, chip: achievementCountText(state) };
  const ending = state.ending;
  if (ending === null) {
    return { ...base, title: "Trophies", sub: "Everything you've unlocked so far.", choices: [] };
  }
  const def = GAME_ENDINGS.find((item) => item.id === ending.chosenEndingId);
  const unlocked = ending.unlockedEndingIds.length;
  return {
    ...base,
    title: def?.title ?? "The end",
    sub: def ? `${def.tagline} ${def.summary}` : "",
    choices: endingChoices(state, unlocked),
    note: `Ending ${String(unlocked)}/${String(GAME_ENDINGS.length)} unlocked`,
  };
}

/** Everything the shared dialog shows for `kind` (null only if core state no longer backs it). */
export function overlayModel(state: GameState, kind: OverlayKind): OverlayModel | null {
  if (kind === "conflict") return state.mergeConflict && conflictOverlay(state.mergeConflict);
  if (kind === "boss") return state.boss && bossOverlay(state.boss);
  if (kind === "finale") return finaleOverlay(state);
  return kind === "jobhop" ? JOB_HOP : trophiesOverlay(state);
}

export interface AchievementRow {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly unlocked: boolean;
}

/** All 30 achievements, unlocked first; secret ones stay masked until earned. */
export function achievementRows(state: GameState): readonly AchievementRow[] {
  const owned = new Set(state.achievements);
  const rows = V1_ACHIEVEMENTS.map((def) => {
    const unlocked = owned.has(def.id);
    const hide = def.isSecret && !unlocked;
    return {
      id: def.id,
      title: hide ? "Secret achievement" : def.title,
      description: hide ? "Keep playing to find out." : def.description,
      unlocked,
    };
  });
  return [...rows.filter((row) => row.unlocked), ...rows.filter((row) => !row.unlocked)];
}

/** `7 / 30 unlocked` */
export function achievementCountText(state: GameState): string {
  const known = state.achievements.filter((id) => getAchievement(id) !== undefined).length;
  return `${String(known)} / ${String(V1_ACHIEVEMENTS.length)} unlocked`;
}
