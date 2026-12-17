import { err, invariant } from "../assert";
import type { Result } from "../assert";
import { SAVE_VERSION } from "../state";
import type { GameState } from "../state";
import type { SaveEnvelope, SaveParseError } from "./guard-utils";
import { migrateSave } from "./migrations";

export type { SaveEnvelope, SaveParseError };
export { migrateSave };

/** Serializes GameState into a deterministic versioned JSON save envelope. */
export function serializeSave(state: GameState, savedAtMs: number): string {
  invariant(
    Number.isFinite(savedAtMs) && savedAtMs >= 0,
    "savedAtMs must be a non-negative finite number",
  );
  const envelope: SaveEnvelope = {
    version: SAVE_VERSION,
    savedAt: Math.trunc(savedAtMs),
    state,
  };
  return JSON.stringify(envelope);
}

/** Parses, migrates, validates, and clamps a raw JSON save payload without throwing. */
export function parseSave(rawJson: string): Result<SaveEnvelope, SaveParseError> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (error) {
    return err({ kind: "invalid_json", message: `Failed to parse save JSON: ${String(error)}` });
  }
  return migrateSave(parsed);
}
