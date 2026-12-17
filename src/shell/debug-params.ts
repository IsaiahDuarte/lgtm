import { err, ok } from "../core/assert";
import type { Result } from "../core/assert";
import type { ActNumber } from "../core/domain-types";

/** Minimum allowed dev-only simulation speed multiplier (?speed=N). */
export const MIN_SPEED_MULTIPLIER = 0.1;

/** Maximum allowed dev-only simulation speed multiplier (?speed=N). */
export const MAX_SPEED_MULTIPLIER = 100;

/** Dev-only URL query parameters controlling debug tools (engineering.md §12). */
export interface DebugParams {
  readonly debugOverlay: boolean;
  readonly speedMultiplier: number;
  readonly startAct: ActNumber | null;
  readonly seed: number | null;
}

/** Query parameter names supported in dev mode. */
export type DebugParamName = "debug" | "speed" | "act" | "seed";

/** Typed parse failure returned when a dev-only query parameter has an invalid value. */
export interface DebugParseError {
  readonly param: DebugParamName;
  readonly rawValue: string;
  readonly message: string;
}

/** Safe defaults always returned in production builds or when no query params are present. */
export const DEFAULT_DEBUG_PARAMS: DebugParams = {
  debugOverlay: false,
  speedMultiplier: 1,
  startAct: null,
  seed: null,
};

const INTEGER_PATTERN = /^-?\d+$/;

function parseDebugFlag(raw: string | null): Result<boolean, DebugParseError> {
  if (raw === null) return ok(false);
  const normalized = raw.trim().toLowerCase();
  if (normalized === "1" || normalized === "true") return ok(true);
  if (normalized === "0" || normalized === "false") return ok(false);
  return err({
    param: "debug",
    rawValue: raw,
    message: `Invalid debug flag "${raw}": expected 1, 0, true, or false`,
  });
}

function parseSpeedMultiplier(raw: string | null): Result<number, DebugParseError> {
  if (raw === null) return ok(1);
  const trimmed = raw.trim();
  const parsed = Number(trimmed);
  if (trimmed.length === 0 || !Number.isFinite(parsed) || parsed <= 0) {
    return err({
      param: "speed",
      rawValue: raw,
      message: `Invalid speed multiplier "${raw}": expected a finite number > 0`,
    });
  }
  const clamped = Math.min(MAX_SPEED_MULTIPLIER, Math.max(MIN_SPEED_MULTIPLIER, parsed));
  return ok(clamped);
}

function parseStartAct(raw: string | null): Result<ActNumber | null, DebugParseError> {
  if (raw === null) return ok(null);
  const trimmed = raw.trim();
  if (trimmed === "1") return ok(1);
  if (trimmed === "2") return ok(2);
  if (trimmed === "3") return ok(3);
  return err({
    param: "act",
    rawValue: raw,
    message: `Invalid act "${raw}": expected 1, 2, or 3`,
  });
}

function parseSeed(raw: string | null): Result<number | null, DebugParseError> {
  if (raw === null) return ok(null);
  const trimmed = raw.trim();
  if (!INTEGER_PATTERN.test(trimmed)) {
    return err({
      param: "seed",
      rawValue: raw,
      message: `Invalid seed "${raw}": expected a finite integer`,
    });
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed)) {
    return err({
      param: "seed",
      rawValue: raw,
      message: `Invalid seed "${raw}": integer exceeds safe range`,
    });
  }
  return ok(parsed);
}

/**
 * Parses dev-only debug query parameters (?debug=1, ?speed=N, ?act=1|2|3, ?seed=S).
 * Always returns safe defaults when `allowDevTools` is false (production builds).
 */
export function parseDebugParams(
  search: string,
  allowDevTools: boolean,
): Result<DebugParams, DebugParseError> {
  if (!allowDevTools) {
    return ok({ ...DEFAULT_DEBUG_PARAMS });
  }

  const params = new URLSearchParams(search);
  const debugOverlay = parseDebugFlag(params.get("debug"));
  if (!debugOverlay.ok) return debugOverlay;

  const speedMultiplier = parseSpeedMultiplier(params.get("speed"));
  if (!speedMultiplier.ok) return speedMultiplier;

  const startAct = parseStartAct(params.get("act"));
  if (!startAct.ok) return startAct;

  const seed = parseSeed(params.get("seed"));
  if (!seed.ok) return seed;

  return ok({
    debugOverlay: debugOverlay.value,
    speedMultiplier: speedMultiplier.value,
    startAct: startAct.value,
    seed: seed.value,
  });
}
