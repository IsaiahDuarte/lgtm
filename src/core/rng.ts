import { invariant } from "./assert";
import type { Ratio } from "./units";

const UINT32_RANGE = 0x1_0000_0000;
const FNV_OFFSET_BASIS = 0x811c_9dc5;
const FNV_PRIME = 0x0100_0193;
const SPLITMIX_INCREMENT = 0x9e37_79b9;

/** Closed set of permitted deterministic RNG sub-streams across core systems. */
export const RNG_STREAM_NAMES = [
  "editor",
  "bugs",
  "review",
  "ci",
  "incidents",
  "events",
  "golden_prompt",
  "squawk",
  "tickets",
  "dopamine",
  "v6",
  "v9",
] as const;

/** Typed union of valid RNG sub-stream names (prevents arbitrary or prototype-polluting keys). */
export type RngStreamName = (typeof RNG_STREAM_NAMES)[number];

const VALID_STREAM_SET: ReadonlySet<string> = new Set(RNG_STREAM_NAMES);

/** Plain JSON-serializable state for the deterministic PRNG and its named sub-streams. */
export interface RngState {
  readonly seed: number;
  readonly counter: number;
  readonly streams: Readonly<Partial<Record<RngStreamName, number>>>;
}

/** Result of a pure random draw, returning both the value and advanced RNG handle. */
export interface RngRoll<T> {
  readonly value: T;
  readonly rng: Rng;
}

/** Result of a safe sub-stream draw that returns the updated root RngState directly. */
export interface RngStreamDraw<T> {
  readonly value: T;
  readonly rngState: RngState;
}

/** Pure, immutable seeded RNG supporting independent named sub-streams. */
export interface Rng {
  readonly state: RngState;
  nextFloat(): RngRoll<number>;
  nextInt(minInclusive: number, maxInclusive: number): RngRoll<number>;
  nextChance(probability: Ratio): RngRoll<boolean>;
  fork(streamName: RngStreamName): Rng;
  withStreamState(streamName: RngStreamName, child: RngState): Rng;
}

function toUint32(value: number): number {
  return value >>> 0;
}

/** Hashes a string into a 32-bit unsigned integer via FNV-1a. */
function hashString(input: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return toUint32(hash);
}

/**
 * Counter-based SplitMix32 mixer.
 *
 * Sequence-offset property: `SPLITMIX_INCREMENT` (0x9e3779b9) is odd, so
 * `seed + (counter + 1) * 0x9e3779b9 (mod 2^32)` is a full-period 2^32 Weyl
 * cycle passed through the bijective SplitMix32 finalizer. Distinct stream seeds
 * derived via `deriveStreamSeed` start at independent offsets along the 2^32
 * sequence, avoiding overlap across any realistic session length (< 2^32 draws).
 */
function mixWord(seed: number, counter: number): number {
  let z = toUint32(seed + Math.imul(counter + 1, SPLITMIX_INCREMENT));
  z = Math.imul(z ^ (z >>> 16), 0x85eb_ca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2_ae35);
  return toUint32(z ^ (z >>> 16));
}

function assertValidStreamName(streamName: string): void {
  invariant(VALID_STREAM_SET.has(streamName), `Unknown RNG stream name: ${streamName}`);
}

function deriveStreamSeed(parentSeed: number, streamName: RngStreamName): number {
  assertValidStreamName(streamName);
  const nameHash = hashString(streamName);
  return mixWord(parentSeed ^ nameHash, nameHash);
}

function rollFloat(state: RngState, isForked: boolean): RngRoll<number> {
  const word = mixWord(state.seed, state.counter);
  const nextState: RngState = { ...state, counter: state.counter + 1 };
  return { value: word / UINT32_RANGE, rng: createRngHandle(nextState, isForked) };
}

function rollInt(
  state: RngState,
  isForked: boolean,
  minInclusive: number,
  maxInclusive: number,
): RngRoll<number> {
  invariant(Number.isInteger(minInclusive), "minInclusive must be an integer");
  invariant(Number.isInteger(maxInclusive), "maxInclusive must be an integer");
  invariant(minInclusive <= maxInclusive, "minInclusive must be <= maxInclusive");
  const roll = rollFloat(state, isForked);
  const span = maxInclusive - minInclusive + 1;
  return { value: minInclusive + Math.floor(roll.value * span), rng: roll.rng };
}

function forkStream(state: RngState, isForked: boolean, streamName: RngStreamName): Rng {
  invariant(!isForked, "Cannot fork an already-forked RNG stream");
  const childState: RngState = {
    seed: deriveStreamSeed(state.seed, streamName),
    counter: state.streams[streamName] ?? 0,
    streams: {},
  };
  return createRngHandle(childState, true);
}

function mergeStreamState(
  state: RngState,
  isForked: boolean,
  streamName: RngStreamName,
  child: RngState,
): Rng {
  invariant(!isForked, "Cannot merge stream state into a forked RNG stream");
  const expectedSeed = deriveStreamSeed(state.seed, streamName);
  invariant(
    child.seed === expectedSeed,
    `RNG stream seed mismatch for "${streamName}": expected ${String(expectedSeed)}, got ${String(child.seed)}`,
  );
  const priorCounter = state.streams[streamName] ?? 0;
  invariant(
    Number.isInteger(child.counter) && child.counter >= priorCounter,
    `RNG stream counter for "${streamName}" must be an integer >= ${String(priorCounter)}`,
  );
  return createRngHandle(
    {
      ...state,
      streams: { ...state.streams, [streamName]: child.counter },
    },
    false,
  );
}

function createRngHandle(state: RngState, isForked: boolean): Rng {
  return {
    state,
    nextFloat: () => rollFloat(state, isForked),
    nextInt: (minInclusive, maxInclusive) => rollInt(state, isForked, minInclusive, maxInclusive),
    nextChance(probability: Ratio): RngRoll<boolean> {
      const roll = rollFloat(state, isForked);
      return { value: roll.value < probability, rng: roll.rng };
    },
    fork: (streamName) => forkStream(state, isForked, streamName),
    withStreamState: (streamName, child) => mergeStreamState(state, isForked, streamName, child),
  };
}

/** Creates an initial serializable RNG state from a numeric seed. */
export function createRngState(seed: number): RngState {
  invariant(Number.isFinite(seed), "RNG seed must be finite");
  return { seed: toUint32(Math.trunc(seed)), counter: 0, streams: {} };
}

/** Creates an immutable root Rng handle backed by a serializable RngState. */
export function createRng(state: RngState): Rng {
  return createRngHandle(state, false);
}

/** Runs a pure draw against a named sub-stream and returns both the value and updated root RngState. */
export function drawFrom<T>(
  rngState: RngState,
  streamName: RngStreamName,
  draw: (rng: Rng) => RngRoll<T>,
): RngStreamDraw<T> {
  const root = createRng(rngState);
  const stream = root.fork(streamName);
  const roll = draw(stream);
  const updated = root.withStreamState(streamName, roll.rng.state);
  return { value: roll.value, rngState: updated.state };
}
