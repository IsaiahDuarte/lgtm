import { err, ok } from "../assert";
import type { Result } from "../assert";
import type { ActNumber } from "../domain-types";
import type { GameState } from "../state";

/** Versioned persistence envelope written to storage and export files. */
export interface SaveEnvelope {
  readonly version: number;
  readonly savedAt: number;
  readonly state: GameState;
}

/** Typed failure reasons returned by save parsing and migration boundaries. */
export type SaveParseError =
  | { readonly kind: "invalid_json"; readonly message: string }
  | { readonly kind: "invalid_envelope"; readonly message: string }
  | {
      readonly kind: "unsupported_future_version";
      readonly version: number;
      readonly maxSupportedVersion: number;
      readonly message: string;
    }
  | { readonly kind: "corrupt_state"; readonly message: string };

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/** Constructs a typed corrupt_state error Result. */
export function corrupt(message: string): Result<never, SaveParseError> {
  return err({ kind: "corrupt_state", message });
}

/** Narrows an unknown value to a non-null, non-array plain object record. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Narrows an unknown value to a finite JavaScript number. */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Validates an optional nested object section, returning undefined when omitted. */
export function readSection(
  obj: Record<string, unknown>,
  key: string,
): Result<Record<string, unknown> | undefined, SaveParseError> {
  const value = obj[key];
  if (value === undefined) return ok(undefined);
  if (!isPlainObject(value)) return corrupt(`${key} must be an object`);
  return ok(value);
}

/** Validates a finite number field or returns fallback when omitted. */
export function readFinite(
  obj: Record<string, unknown>,
  key: string,
  fallback: number,
  path: string,
): Result<number, SaveParseError> {
  const value = obj[key];
  if (value === undefined) return ok(fallback);
  if (!isFiniteNumber(value)) return corrupt(`${path} must be a finite number`);
  return ok(value);
}

/** Validates a finite number field and clamps negative values to 0. */
export function readNonNeg(
  obj: Record<string, unknown>,
  key: string,
  fallback: number,
  path: string,
): Result<number, SaveParseError> {
  const result = readFinite(obj, key, fallback, path);
  if (!result.ok) return result;
  return ok(Math.max(0, result.value));
}

/** Validates a finite integer field and clamps it to at least minValue. */
export function readClampedInt(
  obj: Record<string, unknown>,
  key: string,
  fallback: number,
  path: string,
  minValue = 0,
): Result<number, SaveParseError> {
  const result = readFinite(obj, key, fallback, path);
  if (!result.ok) return result;
  return ok(Math.max(minValue, Math.trunc(result.value)));
}

/** Validates a nullable finite number field and clamps non-null values to >= 0. */
export function readNullableNonNeg(
  obj: Record<string, unknown>,
  key: string,
  fallback: number | null,
  path: string,
): Result<number | null, SaveParseError> {
  const value = obj[key];
  if (value === undefined) return ok(fallback);
  if (value === null) return ok(null);
  if (!isFiniteNumber(value)) return corrupt(`${path} must be a finite number or null`);
  return ok(Math.max(0, value));
}

/** Validates a boolean field or returns fallback when omitted. */
export function readBool(
  obj: Record<string, unknown>,
  key: string,
  fallback: boolean,
  path: string,
): Result<boolean, SaveParseError> {
  const value = obj[key];
  if (value === undefined) return ok(fallback);
  if (typeof value !== "boolean") return corrupt(`${path} must be a boolean`);
  return ok(value);
}

/** Validates a string field or returns fallback when omitted. */
export function readStr(
  obj: Record<string, unknown>,
  key: string,
  fallback: string,
  path: string,
): Result<string, SaveParseError> {
  const value = obj[key];
  if (value === undefined) return ok(fallback);
  if (typeof value !== "string") return corrupt(`${path} must be a string`);
  return ok(value);
}

/** Validates a required string field. */
export function requireStr(
  obj: Record<string, unknown>,
  key: string,
  path: string,
): Result<string, SaveParseError> {
  const value = obj[key];
  if (typeof value !== "string") return corrupt(`${path} must be a string`);
  return ok(value);
}

/** Validates a nullable string field or returns fallback when omitted. */
export function readNullableStr(
  obj: Record<string, unknown>,
  key: string,
  fallback: string | null,
  path: string,
): Result<string | null, SaveParseError> {
  const value = obj[key];
  if (value === undefined) return ok(fallback);
  if (value === null) return ok(null);
  if (typeof value !== "string") return corrupt(`${path} must be a string or null`);
  return ok(value);
}

/** Validates an array of strings or returns fallback when omitted. */
export function readStrArray(
  obj: Record<string, unknown>,
  key: string,
  fallback: readonly string[],
  path: string,
): Result<readonly string[], SaveParseError> {
  const value = obj[key];
  if (value === undefined) return ok(fallback);
  return validateArray(value, path, (item, itemPath) =>
    typeof item === "string" ? ok(item) : corrupt(`${itemPath} must be a string`),
  );
}

/** Validates a string-to-non-negative-integer map, rejecting prototype-polluting keys. */
export function readIntMap(
  obj: Record<string, unknown>,
  key: string,
  fallback: Readonly<Record<string, number>>,
  path: string,
): Result<Readonly<Record<string, number>>, SaveParseError> {
  const value = obj[key];
  if (value === undefined) return ok(fallback);
  if (!isPlainObject(value)) return corrupt(`${path} must be an object`);
  const out: Record<string, number> = {};
  for (const [entryKey, entryVal] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(entryKey)) return corrupt(`${path} contains forbidden key ${entryKey}`);
    if (!isFiniteNumber(entryVal)) return corrupt(`${path}.${entryKey} must be a finite number`);
    out[entryKey] = Math.max(0, Math.trunc(entryVal));
  }
  return ok(out);
}

/** Validates an array by applying an element validator to every entry. */
export function validateArray<T>(
  raw: unknown,
  path: string,
  validateItem: (item: unknown, itemPath: string) => Result<T, SaveParseError>,
): Result<readonly T[], SaveParseError> {
  if (!Array.isArray(raw)) return corrupt(`${path} must be an array`);
  const items: T[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const result = validateItem(raw[i], `${path}[${String(i)}]`);
    if (!result.ok) return result;
    items.push(result.value);
  }
  return ok(items);
}

/** Matches an unknown value against an exhaustive readonly list of literal strings. */
export function pickLiteral<T extends string>(
  value: unknown,
  allowed: readonly T[],
  path: string,
): Result<T, SaveParseError> {
  for (const candidate of allowed) {
    if (value === candidate) return ok(candidate);
  }
  return corrupt(`${path} has invalid value`);
}

/** Validates an ActNumber literal (1 | 2 | 3). */
export function pickActNumber(value: unknown, path: string): Result<ActNumber, SaveParseError> {
  if (value === 1 || value === 2 || value === 3) return ok(value);
  return corrupt(`${path} must be 1, 2, or 3`);
}

/** Returns true when a key is unsafe to copy into a plain dictionary. */
export function isForbiddenKey(key: string): boolean {
  return FORBIDDEN_KEYS.has(key);
}
