/**
 * Pure model of the dock while a takeover owns the editor: the Clicker Dock *becomes* the event's
 * tactile action buttons (or one calm status line while the player works in the takeover itself).
 * Effects are data (`command` / local `stay` / `accept-offer` / `close-result`) so this runs in Vitest.
 */
import { JOB_HOP_PERKS } from "../core/content/act23/bosses-endings";
import type { Command } from "../core/commands";
import type { PerkId } from "../core/domain-types";
import type { GameState } from "../core/state";
import { activeIncident } from "./incident-model";
import { BOSS_ACTIONS } from "./takeover-model";
import type { HostTakeoverKind } from "./takeover-model";

export type TakeoverTone = "approve" | "neutral" | "danger";

export type TakeoverEffect =
  | { readonly kind: "command"; readonly command: Command }
  | { readonly kind: "stay" }
  | { readonly kind: "accept-offer" }
  | { readonly kind: "close-result" };

export interface TakeoverActionSpec {
  readonly id: string;
  readonly label: string;
  readonly sub: string;
  readonly tone: TakeoverTone;
  /** Keyboard shortcut (`Space`, `R`, `1`, `Escape` …) or null. */
  readonly key: string | null;
  readonly disabled: boolean;
  readonly effect: TakeoverEffect;
}

export interface TakeoverDockSpec {
  /** One calm instruction line when the work happens inside the takeover (no buttons). */
  readonly status: string | null;
  readonly actions: readonly TakeoverActionSpec[];
}

/** Local (UI-only) takeover state the dock needs. */
export interface TakeoverLocal {
  readonly selectedPerkId: PerkId | null;
}

function action(
  id: string,
  label: string,
  sub: string,
  tone: TakeoverTone,
  key: string | null,
  effect: TakeoverEffect,
  disabled = false,
): TakeoverActionSpec {
  return { id, label, sub, tone, key, disabled, effect };
}

function command(value: Command): TakeoverEffect {
  return { kind: "command", command: value };
}

function incidentDock(state: GameState): TakeoverDockSpec {
  const incident = activeIncident(state);
  if (incident === null) return { status: null, actions: [] };
  if (incident.phase === "triage") {
    return { status: "Tap the log lines behind the outage", actions: [] };
  }
  const rollback = command({ type: "IncidentChooseResolution", resolution: "rollback" });
  const hotfix = command({ type: "IncidentChooseResolution", resolution: "hotfix" });
  return {
    status: null,
    actions: [
      action("rollback", "Rollback", "Safe · 60 s cooldown", "approve", "Space", rollback),
      action("hotfix", "Hotfix", "Fast · may ship a new bug", "neutral", "H", hotfix),
    ],
  };
}

function bossDock(state: GameState): TakeoverDockSpec {
  const boss = state.boss;
  if (boss === null) return { status: null, actions: [] };
  const sub = `Stage ${String(boss.stage)}/${String(boss.totalStages)}`;
  const trigger = command({ type: "TriggerBossAction" });
  const label = BOSS_ACTIONS[boss.minigameKind];
  return { status: null, actions: [action("boss", label, sub, "approve", "Space", trigger)] };
}

function auditDock(state: GameState): TakeoverDockSpec {
  const left =
    (state.boss?.target ?? 0) -
    (state.boss?.secretLines ?? []).filter((line) => line.scrubbed).length;
  const noun = left === 1 ? "secret" : "secrets";
  return { status: `Tap the lines that leak a secret · ${String(left)} ${noun} left`, actions: [] };
}

function conflictDock(state: GameState): TakeoverDockSpec {
  const conflict = state.mergeConflict;
  if (conflict === null) return { status: null, actions: [] };
  const ours = command({ type: "ResolveMergeConflict", choice: "ours" });
  const theirs = command({ type: "ResolveMergeConflict", choice: "theirs" });
  const laneA = `Lane ${String(conflict.laneA + 1)}`;
  const laneB = `Lane ${String(conflict.laneB + 1)}`;
  return {
    status: null,
    actions: [
      action("ours", "Keep Ours", laneA, "neutral", "1", ours),
      action("theirs", "Keep Theirs", laneB, "neutral", "2", theirs),
    ],
  };
}

/** Lowest-index legacy block still standing (Space smashes it), or null when all are rubble. */
export function nextRewriteBlock(state: GameState): number | null {
  const block = state.v6.rewrite?.blocks.find((item) => item.hitsLeft > 0);
  return block === undefined ? null : block.index;
}

function rewriteDock(state: GameState): TakeoverDockSpec {
  const rewrite = state.v6.rewrite;
  if (rewrite === null) return { status: null, actions: [] };
  const next = nextRewriteBlock(state);
  const sub = `Smashed ${String(rewrite.smashed)}/${String(rewrite.target)}`;
  const smash = command({ type: "SmashRewriteBlock", blockIndex: next ?? 0 });
  return {
    status: null,
    actions: [action("smash", "Smash next", sub, "approve", "Space", smash, next === null)],
  };
}

function jobHopDock(local: TakeoverLocal): TakeoverDockSpec {
  const perk = JOB_HOP_PERKS.find((item) => item.id === local.selectedPerkId);
  const sub = perk ? `Join Sprout · ${perk.name}` : "Pick a perk first";
  const accept: TakeoverEffect = { kind: "accept-offer" };
  return {
    status: null,
    actions: [
      action("accept", "Accept Offer", sub, "approve", "Space", accept, perk === undefined),
      action("stay", "Stay", "Keep shipping at Bluefin", "neutral", "Escape", { kind: "stay" }),
    ],
  };
}

function finaleDock(state: GameState): TakeoverDockSpec {
  const seen = state.ending?.unlockedEndingIds ?? [];
  const mark = (id: string): string => (seen.some((item) => item === id) ? " · seen" : "");
  const lgtm = command({ type: "ChooseFinaleEnding", choice: "lgtm" });
  const review = command({ type: "ChooseFinaleEnding", choice: "review" });
  return {
    status: null,
    actions: [
      action(
        "lgtm",
        "LGTM",
        `Ship all 10,482 files${mark("ending_lgtm_chaos")}`,
        "approve",
        "Space",
        lgtm,
      ),
      action(
        "review",
        "Review",
        `Read the monster diff${mark("ending_review_true")}`,
        "neutral",
        "R",
        review,
      ),
    ],
  };
}

/** The dock for `kind` while its takeover owns the editor. */
export function takeoverDock(
  state: GameState,
  kind: HostTakeoverKind,
  local: TakeoverLocal,
): TakeoverDockSpec {
  switch (kind) {
    case "incident":
      return incidentDock(state);
    case "boss":
      return bossDock(state);
    case "audit":
      return auditDock(state);
    case "conflict":
      return conflictDock(state);
    case "rewrite":
      return rewriteDock(state);
    case "jobhop":
      return jobHopDock(local);
    case "finale":
      return finaleDock(state);
  }
}

/** The dock under the post-incident result card: one calm way back to the code. */
export const RESULT_DOCK: TakeoverDockSpec = {
  status: null,
  actions: [action("close", "Back to code", "", "approve", "Space", { kind: "close-result" })],
};
