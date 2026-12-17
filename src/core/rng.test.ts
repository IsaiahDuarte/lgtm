import { describe, expect, it } from "vitest";
import { createRng, createRngState, drawFrom } from "./rng";
import type { Rng, RngState, RngStreamName } from "./rng";
import { ratio } from "./units";

function isRngState(value: unknown): value is RngState {
  if (typeof value !== "object" || value === null) return false;
  return "seed" in value && "counter" in value && "streams" in value;
}

function sampleFloats(initial: Rng, count: number): { values: number[]; rng: Rng } {
  const values: number[] = [];
  let current = initial;
  for (let i = 0; i < count; i += 1) {
    const roll = current.nextFloat();
    values.push(roll.value);
    current = roll.rng;
  }
  return { values, rng: current };
}

describe("deterministic seeded RNG", () => {
  it("produces identical sequences for the same seed without mutating prior handles", () => {
    const first = createRng(createRngState(1337));
    const second = createRng(createRngState(1337));

    const runA = sampleFloats(first, 20);
    const runB = sampleFloats(first, 20);
    const runC = sampleFloats(second, 20);

    expect(runA.values).toEqual(runB.values);
    expect(runA.values).toEqual(runC.values);
  });

  it("isolates forked sub-streams so extra rolls in one stream do not shift another", () => {
    const root = createRng(createRngState(2026));
    const incidentsBaseline = sampleFloats(root.fork("incidents"), 10).values;
    const eventsBaseline = sampleFloats(root.fork("events"), 10).values;

    const afterExtraIncidentRolls = sampleFloats(root.fork("incidents"), 25);
    const updatedRoot = root.withStreamState("incidents", afterExtraIncidentRolls.rng.state);

    const eventsAfter = sampleFloats(updatedRoot.fork("events"), 10).values;
    expect(eventsAfter).toEqual(eventsBaseline);
    expect(incidentsBaseline).not.toEqual(eventsBaseline);

    // Resuming the forked stream continues where its saved counter left off.
    const nextAfter25 = updatedRoot.fork("incidents").nextFloat().value;
    const roll26Direct = sampleFloats(root.fork("incidents"), 26).values[25];
    expect(nextAfter25).toBe(roll26Direct);
  });

  it("persists sub-stream counters deterministically through drawFrom()", () => {
    const start = createRngState(777);
    const first = drawFrom(start, "bugs", (rng) => rng.nextInt(1, 100));
    const second = drawFrom(first.rngState, "bugs", (rng) => rng.nextInt(1, 100));
    const thirdCi = drawFrom(second.rngState, "ci", (rng) => rng.nextFloat());

    // Replaying the same sequence from the same seed yields identical values and counters.
    const replayFirst = drawFrom(start, "bugs", (rng) => rng.nextInt(1, 100));
    const replaySecond = drawFrom(replayFirst.rngState, "bugs", (rng) => rng.nextInt(1, 100));
    const replayCi = drawFrom(start, "ci", (rng) => rng.nextFloat());

    expect(first.value).toBe(replayFirst.value);
    expect(second.value).toBe(replaySecond.value);
    expect(thirdCi.value).toBe(replayCi.value);
    expect(thirdCi.rngState.streams.bugs).toBe(2);
    expect(thirdCi.rngState.streams.ci).toBe(1);
    expect(start.streams).toEqual({});
  });

  it("rejects wrong-stream merges and nested forks", () => {
    const root = createRng(createRngState(42));
    const eventsStream = root.fork("events");
    const advancedEvents = eventsStream.nextFloat().rng;

    // Merging another stream's child state into "incidents" must fail.
    expect(() => root.withStreamState("incidents", advancedEvents.state)).toThrow(
      'RNG stream seed mismatch for "incidents"',
    );
    // Merging the root state as a child stream must fail.
    expect(() => root.withStreamState("incidents", root.state)).toThrow(
      'RNG stream seed mismatch for "incidents"',
    );
    // Returning a mismatched stream from drawFrom must fail.
    expect(() =>
      drawFrom(root.state, "incidents", () => ({ value: 1, rng: advancedEvents })),
    ).toThrow('RNG stream seed mismatch for "incidents"');

    // Rewinding a stream's counter must fail.
    const saved = root.withStreamState("events", advancedEvents.state);
    expect(() => saved.withStreamState("events", eventsStream.state)).toThrow(
      'RNG stream counter for "events" must be an integer >= 1',
    );

    // Nested forks and merging into a forked stream are forbidden.
    expect(() => eventsStream.fork("bugs")).toThrow("Cannot fork an already-forked RNG stream");
    expect(() => eventsStream.withStreamState("events", advancedEvents.state)).toThrow(
      "Cannot merge stream state into a forked RNG stream",
    );
  });

  it("rejects invalid stream names at both compile time and runtime", () => {
    const rng = createRng(createRngState(7));
    // @ts-expect-error arbitrary strings must not be accepted as RngStreamName
    const bogusStream: RngStreamName = "__proto__";

    expect(() => rng.fork(bogusStream)).toThrow("Unknown RNG stream name: __proto__");
    expect(() => rng.withStreamState(bogusStream, rng.state)).toThrow(
      "Unknown RNG stream name: __proto__",
    );
  });

  it("round-trips through JSON serialization and resumes identically", () => {
    const start = createRng(createRngState(9001));
    const firstBatch = sampleFloats(start, 5);
    const withSubStream = drawFrom(firstBatch.rng.state, "squawk", (rng) => rng.nextFloat());
    const serialized = JSON.stringify(withSubStream.rngState);
    const parsed: unknown = JSON.parse(serialized);
    expect(isRngState(parsed)).toBe(true);
    if (!isRngState(parsed)) return;

    const restored = createRng(parsed);
    expect(sampleFloats(restored, 10).values).toEqual(
      sampleFloats(createRng(withSubStream.rngState), 10).values,
    );
    expect(drawFrom(parsed, "squawk", (rng) => rng.nextFloat()).value).toBe(
      drawFrom(withSubStream.rngState, "squawk", (rng) => rng.nextFloat()).value,
    );
  });

  it("generates bounded integers and chance rolls accurately", () => {
    let rng = createRng(createRngState(42));
    const seen = new Set<number>();
    for (let i = 0; i < 200; i += 1) {
      const roll = rng.nextInt(1, 6);
      expect(roll.value).toBeGreaterThanOrEqual(1);
      expect(roll.value).toBeLessThanOrEqual(6);
      seen.add(roll.value);
      rng = roll.rng;
    }
    expect(seen.size).toBe(6);

    expect(rng.nextChance(ratio(0)).value).toBe(false);
    expect(rng.nextChance(ratio(1)).value).toBe(true);
  });

  it("passes a uniform distribution chi-squared check across 10 buckets", () => {
    const sampleCount = 10_000;
    const bucketCount = 10;
    const buckets = new Array<number>(bucketCount).fill(0);
    let rng = createRng(createRngState(424242));

    for (let i = 0; i < sampleCount; i += 1) {
      const roll = rng.nextFloat();
      expect(roll.value).toBeGreaterThanOrEqual(0);
      expect(roll.value).toBeLessThan(1);
      const idx = Math.floor(roll.value * bucketCount);
      buckets[idx] = (buckets[idx] ?? 0) + 1;
      rng = roll.rng;
    }

    const expected = sampleCount / bucketCount;
    const chiSquared = buckets.reduce(
      (sum, observed) => sum + (observed - expected) ** 2 / expected,
      0,
    );
    // 9 degrees of freedom, p = 0.001 critical value is 27.88.
    expect(chiSquared).toBeLessThan(27.88);
  });

  it("validates invalid seeds and integer bounds", () => {
    expect(() => createRngState(Number.NaN)).toThrow("RNG seed must be finite");
    const rng = createRng(createRngState(7));
    expect(() => rng.nextInt(5, 2)).toThrow("minInclusive must be <= maxInclusive");
    expect(() => rng.nextInt(1.2, 3)).toThrow("minInclusive must be an integer");
    expect(() => rng.nextInt(1, 3.4)).toThrow("maxInclusive must be an integer");
  });
});
