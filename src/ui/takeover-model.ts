/**
 * Pure, DOM-free model of the editor-region event takeovers (incident, boss, The Audit, merge
 * conflict, The Rewrite, job-hop offer, The PR finale): which one owns the editor right now, and its
 * band (title + icon + band colour + timer). Never reads hidden answers (`correctSide`, `isSecret`,
 * `isRootCause`) so nothing here can leak them. Runs in Vitest (node).
 */
import { getActBoss } from "../core/content/act23/bosses-endings";
import { EVENTS_TUNING } from "../core/content/events";
import type { BossMinigameKind, BugSeverity, IncidentState } from "../core/domain-types";
import { selectEraState, selectRewriteView } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { formatCountdown } from "./format";
import { TAKEOVER_VISUALS } from "./icon-ids";
import { activeIncident, mttrClock } from "./incident-model";

/** The editor takeovers the phone Back key knows by name; `audit` is The Audit boss. */
export type TakeoverKind = "incident" | "boss" | "audit" | "conflict" | "jobhop" | "finale";

/** Every takeover the host can show, including the V6 Rewrite minigame (spec §2.5). */
export type HostTakeoverKind = TakeoverKind | "rewrite";

/** The Rewrite's band visual (`--band-rewrite` aliases the boss band). */
export const REWRITE_VISUAL = {
  iconId: "rewrite",
  bandClass: "band-rewrite",
  label: "The Rewrite",
} as const;

/** Era 3: an untouched merge conflict waits on the org map this long before opening itself. */
export const ERA3_CONFLICT_AUTO_OPEN_SEC = 6;

export const THE_PR_ID = "act3_the_pr";

/** The one big dock action per boss minigame (Space presses it). */
export const BOSS_ACTIONS: Readonly<Record<BossMinigameKind, string>> = {
  live_demo_sprint: "Ship a live feature",
  merge_conflict_gauntlet: "Resolve a conflict",
  audit_secret_hunt: "Scrub a secret",
  multi_stage_sev1: "Fix the next failure",
  launch_day_traffic: "Scale up a server",
  the_pr_finale: "Review the next file",
};

/** What a job hop keeps (spec-v1.md §7); everything else starts fresh at Sprout. */
export const CARRY_OVER = ["Skills", "Practices", "XP", "Lessons", "Achievements", "Lifetime ARR"];
/** What starts fresh at the new company. */
export const RESETS = ["Tools", "$ budget", "Users", "Ticket backlog"];

/**
 * Era 3 (Swarm Org): a conflict surfaces as a tappable org-map tile instead of seizing the editor,
 * until the player opens it (`openedConflictId`) or it sits untouched for 6 s (spec §3.3.2).
 */
export function isConflictDeferred(state: GameState, openedConflictId: string | null): boolean {
  const conflict = state.mergeConflict;
  if (conflict === null || conflict.id === openedConflictId) return false;
  if (selectEraState(state).era !== "org") return false;
  return conflict.durationSec - conflict.remainingSec < ERA3_CONFLICT_AUTO_OPEN_SEC;
}

/**
 * Highest-priority takeover for this state: conflict > rewrite > finale > boss > incident > job hop.
 * `isJobHopDismissed` is the player's local "Stay for now" (the offer stays open in core).
 */
export function pickTakeover(
  state: GameState,
  isJobHopDismissed: boolean,
  openedConflictId: string | null = null,
): HostTakeoverKind | null {
  if (state.mergeConflict !== null && !isConflictDeferred(state, openedConflictId)) {
    return "conflict";
  }
  if (state.v6.rewrite !== null) return "rewrite";
  if (state.boss?.awaitFinaleChoice) return "finale";
  if (state.boss !== null) return state.boss.secretLines === undefined ? "boss" : "audit";
  if (activeIncident(state) !== null) return "incident";
  if (state.jobHopOffer !== null && !isJobHopDismissed) return "jobhop";
  return null;
}

/** Real minigames pause normal coding; job-hop offers and result cards get no eyebrow. */
const MINIGAME_KINDS: ReadonlySet<HostTakeoverKind> = new Set([
  "incident",
  "boss",
  "audit",
  "conflict",
  "rewrite",
  "finale",
]);

/** The `Work paused` eyebrow for a minigame takeover, or null (job-hop offer, result card). */
export function minigameEyebrow(kind: HostTakeoverKind | "result"): string | null {
  if (kind === "result") return null;
  return MINIGAME_KINDS.has(kind) ? "Work paused" : null;
}

/** Everything the takeover's top band shows; `ratio === null` hides the timer bar. */
export interface TakeoverBand {
  readonly bandClass: string;
  readonly iconId: string;
  readonly title: string;
  readonly timer: string;
  readonly timerCaption: string;
  readonly ratio: number | null;
  readonly spokenTimer: string;
}

const SEV_LEVEL: Readonly<Record<BugSeverity, number>> = { critical: 1, major: 2, minor: 3 };

/** `SEV-2 · Prod incident` (short enough to never truncate at 360px). */
export function incidentTitle(severity: BugSeverity): string {
  return `SEV-${String(SEV_LEVEL[severity])} · Prod incident`;
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

/** MTTR window: the tier you are still on track for and how much of its window is left. */
export function mttrWindow(elapsedSec: number): { readonly tier: string; readonly ratio: number } {
  let floor = 0;
  for (const tier of EVENTS_TUNING.incident.mttrTiers) {
    if (!("maxMttrSec" in tier)) return { tier: tier.tier, ratio: 0 };
    if (elapsedSec < tier.maxMttrSec) {
      const span = tier.maxMttrSec - floor;
      return { tier: tier.tier, ratio: clamp01((tier.maxMttrSec - elapsedSec) / span) };
    }
    floor = tier.maxMttrSec;
  }
  return { tier: "C", ratio: 0 };
}

function sTierTarget(): string {
  return formatCountdown(EVENTS_TUNING.incident.mttrTiers[0].maxMttrSec);
}

function incidentBand(incident: IncidentState): TakeoverBand {
  const visual = TAKEOVER_VISUALS.incident;
  const window = mttrWindow(incident.elapsedSec);
  const hasTapped = incident.logLines.some((line) => line.tapped);
  if (!hasTapped && Math.floor(Math.max(0, incident.elapsedSec)) === 0) {
    const target = sTierTarget();
    return {
      bandClass: visual.bandClass,
      iconId: visual.iconId,
      title: incidentTitle(incident.severity),
      timer: `≤ ${target}`,
      timerCaption: window.tier,
      ratio: window.ratio,
      spokenTimer: `${window.tier} tier target under ${target}`,
    };
  }
  const clock = mttrClock(incident.elapsedSec);
  return {
    bandClass: visual.bandClass,
    iconId: visual.iconId,
    title: incidentTitle(incident.severity),
    timer: clock,
    timerCaption: `${window.tier}-tier`,
    ratio: window.ratio,
    spokenTimer: `${clock} elapsed, on track for ${window.tier} tier`,
  };
}

/** Snap ratio >= 0.99 to 1 so a full countdown bar never shows a right-edge notch. */
const FULL_BAR_SNAP = 0.99;

function countdownBand(
  base: Pick<TakeoverBand, "bandClass" | "iconId" | "title">,
  remainingSec: number,
  durationSec: number,
): TakeoverBand {
  const clock = formatCountdown(remainingSec);
  const rawRatio = clamp01(remainingSec / Math.max(1, durationSec));
  return {
    ...base,
    timer: clock,
    timerCaption: "left",
    ratio: rawRatio >= FULL_BAR_SNAP ? 1 : rawRatio,
    spokenTimer: `${clock} left`,
  };
}

const NO_TIMER = { timer: "", timerCaption: "", ratio: null, spokenTimer: "" } as const;

function rewriteBand(state: GameState): TakeoverBand | null {
  const rewrite = selectRewriteView(state);
  if (rewrite === null) return null;
  const { iconId, bandClass, label } = REWRITE_VISUAL;
  const base = { iconId, bandClass, title: `${label} · “in Rust”` };
  return countdownBand(base, rewrite.remainingSec, rewrite.durationSec);
}

/** The band for `kind` (null only if core state no longer backs it). */
export function takeoverBand(state: GameState, kind: HostTakeoverKind): TakeoverBand | null {
  const { boss, mergeConflict } = state;
  const incident = activeIncident(state);
  if (kind === "incident") return incident && incidentBand(incident);
  if (kind === "rewrite") return rewriteBand(state);
  if (kind === "conflict") {
    if (mergeConflict === null) return null;
    const { iconId, bandClass } = TAKEOVER_VISUALS.conflict;
    const base = { iconId, bandClass, title: "Merge conflict" };
    return countdownBand(base, mergeConflict.remainingSec, mergeConflict.durationSec);
  }
  if (kind === "jobhop") {
    return { ...NO_TIMER, bandClass: "band-offer", iconId: "job-hop-offer", title: "Offer letter" };
  }
  if (boss === null) return null;
  if (kind === "finale") {
    const { iconId, bandClass } = TAKEOVER_VISUALS.finale;
    return { ...NO_TIMER, iconId, bandClass, title: "The PR · Final review" };
  }
  const { bandClass } = TAKEOVER_VISUALS.boss;
  const iconId = kind === "audit" ? "boss-audit" : TAKEOVER_VISUALS.boss.iconId;
  const title = `Boss · ${getActBoss(boss.bossId)?.name ?? "Boss"}`;
  return countdownBand({ bandClass, iconId, title }, boss.remainingSec, boss.durationSec);
}
