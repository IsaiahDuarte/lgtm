import { getSquawkLineDef } from "../content/catalog";
import type { V1SquawkLineDef, V1SquawkTrigger } from "../content/catalog";
import { CORE_TUNING } from "../content/events";
import { ALL_SQUAWK_CHANNEL_IDS } from "../squawk-types";
import type { SquawkMessage, SquawkTemplateVars } from "../squawk-types";
import type { GameState } from "../state";

const ONE_SHOT_TRIGGER_KINDS: ReadonlySet<V1SquawkTrigger["kind"]> = new Set([
  "game_start",
  "first_ship",
  "first_bug_caught",
  "first_pr_bounced",
  "act_start",
  "perf_review_act1",
  "ai_first_initiative",
  "layoffs_event",
  "priya_quits",
  "job_hop_offer",
  "theo_vibe_coding",
  "the_pr_opened",
  "v2_hook",
]);

function sameVars(a: SquawkTemplateVars | undefined, b: SquawkTemplateVars | undefined): boolean {
  const keysA = a === undefined ? [] : Object.keys(a);
  const keysB = b === undefined ? [] : Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a?.[key] !== b?.[key]) return false;
  }
  return true;
}

function resolveLineText(
  lineId: string,
  catalogLookup: ReadonlyMap<string, V1SquawkLineDef>,
): string | null {
  return catalogLookup.get(lineId)?.maskedText ?? getSquawkLineDef(lineId)?.maskedText ?? null;
}

function collectPostedMessages(state: GameState): readonly SquawkMessage[] {
  const out: SquawkMessage[] = [];
  for (const channelId of ALL_SQUAWK_CHANNEL_IDS) {
    const channel = state.squawk.channels[channelId];
    if (channel !== undefined) out.push(...channel.messages);
  }
  return out;
}

/** Returns true when a line represents a scripted one-shot beat or intro line. */
export function isOneShotLine(line: V1SquawkLineDef): boolean {
  return line.beatId !== undefined || ONE_SHOT_TRIGGER_KINDS.has(line.trigger.kind);
}

/**
 * Returns true when an identical lineId or identical static maskedText has already been posted
 * anywhere in Squawk during the current run.
 */
export function hasPostedLineInRun(
  state: GameState,
  line: V1SquawkLineDef,
  vars: SquawkTemplateVars | undefined,
  catalogLines: readonly V1SquawkLineDef[],
): boolean {
  const lookup = new Map(catalogLines.map((item) => [item.id, item]));
  for (const msg of collectPostedMessages(state)) {
    if (msg.lineId === line.id && sameVars(msg.vars, vars)) return true;
    const msgText = resolveLineText(msg.lineId, lookup);
    if (msgText !== null && msgText === line.maskedText && sameVars(msg.vars, vars)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true when an identical lineId or identical maskedText (+ matching vars) was posted
 * within the configured duplicate-line cooldown window.
 */
export function wasPostedWithinCooldown(
  state: GameState,
  line: V1SquawkLineDef,
  vars: SquawkTemplateVars | undefined,
  catalogLines: readonly V1SquawkLineDef[],
): boolean {
  const cooldown = CORE_TUNING.squawk.duplicateLineCooldownSec;
  const now = state.clock.elapsedSec;
  const lookup = new Map(catalogLines.map((item) => [item.id, item]));
  for (const msg of collectPostedMessages(state)) {
    if (now - msg.createdAtSec >= cooldown) continue;
    if (msg.lineId === line.id && sameVars(msg.vars, vars)) return true;
    const msgText = resolveLineText(msg.lineId, lookup);
    if (msgText !== null && msgText === line.maskedText && sameVars(msg.vars, vars)) {
      return true;
    }
  }
  return false;
}
