import { isValidStickerId } from "../content/v6/stickers";
import { V6_TUNING } from "../content/v6/tuning-v6";
import type {
  ActiveSurge,
  AutopilotOutcome,
  AutopilotPhase,
  AutopilotState,
  DebtState,
  RewriteBlock,
  RewriteState,
  StickerState,
  SurgeChoice,
  SurgeState,
} from "../state-v6";
import { dollars, ratio, seconds, users } from "../units";
import { isFiniteNumber, isPlainObject } from "./guard-utils";

const AUTOPILOT_PHASES: readonly AutopilotPhase[] = ["locked", "offered", "running", "done"];
const AUTOPILOT_OUTCOMES: readonly AutopilotOutcome[] = ["brilliant", "cascade", "cancelled"];
const SURGE_CHOICES: readonly SurgeChoice[] = ["lean_in", "patch"];

/** Lenient finite number clamp returning fallback when missing or invalid. */
export function lenientNumber(
  raw: Record<string, unknown>,
  key: string,
  fallback: number,
  minVal = 0,
  maxVal = Number.POSITIVE_INFINITY,
): number {
  const value = raw[key];
  if (!isFiniteNumber(value)) return fallback;
  return Math.min(maxVal, Math.max(minVal, value));
}

/** Lenient integer clamp returning fallback when missing or invalid. */
export function lenientInt(
  raw: Record<string, unknown>,
  key: string,
  fallback: number,
  minVal = 0,
  maxVal = Number.MAX_SAFE_INTEGER,
): number {
  return Math.trunc(lenientNumber(raw, key, fallback, minVal, maxVal));
}

/** Lenient boolean reader returning fallback on non-boolean values. */
export function lenientBool(raw: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = raw[key];
  return typeof value === "boolean" ? value : fallback;
}

/** Lenient string literal matcher returning fallback when value is not in `allowed`. */
export function lenientLiteral<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  for (const item of allowed) {
    if (value === item) return item;
  }
  return fallback;
}

function parseAutoscaleLevel(value: unknown): 0 | 1 | 2 | 3 {
  if (value === 1 || value === 2 || value === 3) return value;
  return 0;
}

function hydrateActiveSurge(raw: unknown): ActiveSurge | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw["id"] === "string" && raw["id"].length > 0 ? raw["id"] : null;
  const kind =
    raw["kind"] === "front_page" || raw["kind"] === "influencer_bug" ? raw["kind"] : null;
  if (id === null || kind === null) return null;
  const durationSec = seconds(lenientNumber(raw, "durationSec", 45, 1, 600));
  const remainingSec = seconds(lenientNumber(raw, "remainingSec", 0, 0, durationSec));
  if (remainingSec <= 0) return null;
  const lastRaw = raw["lastAutoscaleAtSec"];
  const lastAutoscaleAtSec = isFiniteNumber(lastRaw) && lastRaw >= 0 ? seconds(lastRaw) : null;
  const choice =
    raw["choice"] === "lean_in" || raw["choice"] === "patch"
      ? lenientLiteral(raw["choice"], SURGE_CHOICES, "patch")
      : null;
  return {
    id,
    kind,
    remainingSec,
    durationSec,
    autoscaleLevel: parseAutoscaleLevel(raw["autoscaleLevel"]),
    lastAutoscaleAtSec,
    choice,
    roastSeq: lenientInt(raw, "roastSeq", 0, 0),
    roastClockSec: seconds(lenientNumber(raw, "roastClockSec", 0, 0, 60)),
    usersGained: users(lenientInt(raw, "usersGained", 0, 0)),
    dollarsGained: dollars(lenientNumber(raw, "dollarsGained", 0, 0)),
  };
}

/** Leniently hydrates `v6.surge`, defaulting malformed sub-fields safely. */
export function hydrateSurgeState(raw: unknown, defaults: SurgeState): SurgeState {
  if (!isPlainObject(raw)) return defaults;
  return {
    active: hydrateActiveSurge(raw["active"]),
    nextEligibleAtSec: seconds(lenientNumber(raw, "nextEligibleAtSec", defaults.nextEligibleAtSec)),
    count: lenientInt(raw, "count", defaults.count, 0),
  };
}

/** Leniently hydrates `v6.debt`, clamping `level01` to [0, 1] and stacks to [0, max]. */
export function hydrateDebtState(raw: unknown, defaults: DebtState): DebtState {
  if (!isPlainObject(raw)) return defaults;
  return {
    level01: ratio(lenientNumber(raw, "level01", defaults.level01, 0, 1)),
    rewriteStacks: lenientInt(
      raw,
      "rewriteStacks",
      defaults.rewriteStacks,
      0,
      V6_TUNING.techDebt.rewriteMaxStacks,
    ),
    rewriteAnnounced: lenientBool(raw, "rewriteAnnounced", defaults.rewriteAnnounced),
  };
}

function hydrateRewriteBlock(raw: unknown, index: number): RewriteBlock | null {
  if (!isPlainObject(raw)) return null;
  const label = typeof raw["label"] === "string" ? raw["label"] : `legacy_${String(index)}.js`;
  const rustLabel =
    typeof raw["rustLabel"] === "string" ? raw["rustLabel"] : `mod_${String(index)}.rs`;
  const maxHits = lenientInt(raw, "maxHits", 2, 1, 5);
  const hitsLeft = lenientInt(raw, "hitsLeft", maxHits, 0, maxHits);
  return { index, label, rustLabel, hitsLeft, maxHits };
}

/** Leniently hydrates `v6.rewrite`, returning null if missing, expired, or invalid. */
export function hydrateRewriteState(raw: unknown): RewriteState | null {
  if (!isPlainObject(raw) || !Array.isArray(raw["blocks"])) return null;
  const blocks: RewriteBlock[] = [];
  for (let i = 0; i < raw["blocks"].length && i < 24; i += 1) {
    const parsed = hydrateRewriteBlock(raw["blocks"][i], i);
    if (parsed !== null) blocks.push(parsed);
  }
  if (blocks.length === 0) return null;
  const durationSec = seconds(lenientNumber(raw, "durationSec", 30, 1, 300));
  const remainingSec = seconds(lenientNumber(raw, "remainingSec", 0, 0, durationSec));
  if (remainingSec <= 0) return null;
  const smashed = blocks.filter((b) => b.hitsLeft <= 0).length;
  const target = lenientInt(raw, "target", V6_TUNING.rewrite.targetSmashes, 1, blocks.length);
  return { remainingSec, durationSec, blocks, smashed, target };
}

/** Leniently hydrates `v6.stickers`, dropping unknown IDs and deduplicating cleanly. */
export function hydrateStickerState(raw: unknown, defaults: StickerState): StickerState {
  if (!isPlainObject(raw)) return defaults;
  const ownedSet = new Set<string>();
  if (Array.isArray(raw["owned"])) {
    for (const item of raw["owned"]) {
      if (typeof item === "string" && isValidStickerId(item)) ownedSet.add(item);
    }
  }
  const unseenSet = new Set<string>();
  if (Array.isArray(raw["unseen"])) {
    for (const item of raw["unseen"]) {
      if (typeof item === "string" && ownedSet.has(item)) unseenSet.add(item);
    }
  }
  return { owned: [...ownedSet], unseen: [...unseenSet] };
}

/** Leniently hydrates `v6.autopilot`, keeping counters and durations safely bounded. */
export function hydrateAutopilotState(raw: unknown, defaults: AutopilotState): AutopilotState {
  if (!isPlainObject(raw)) return defaults;
  const phase = lenientLiteral(raw["phase"], AUTOPILOT_PHASES, defaults.phase);
  const durationSec = seconds(lenientNumber(raw, "durationSec", defaults.durationSec, 1, 600));
  const remainingSec = seconds(
    phase === "running" ? lenientNumber(raw, "remainingSec", 0, 0, durationSec) : 0,
  );
  const rawLast = raw["lastOutcome"];
  const lastOutcome =
    rawLast === "brilliant" || rawLast === "cascade" || rawLast === "cancelled"
      ? lenientLiteral(rawLast, AUTOPILOT_OUTCOMES, "cancelled")
      : null;
  return {
    phase: phase === "running" && remainingSec <= 0 ? "done" : phase,
    remainingSec,
    durationSec,
    ticketsShipped: lenientInt(raw, "ticketsShipped", defaults.ticketsShipped, 0),
    dollarsEarned: dollars(lenientNumber(raw, "dollarsEarned", defaults.dollarsEarned, 0)),
    bugsShipped: lenientInt(raw, "bugsShipped", defaults.bugsShipped, 0),
    lastOutcome,
  };
}
