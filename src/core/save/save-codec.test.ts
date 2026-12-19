import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { err, ok } from "../assert";
import { createInitialState, DAY_DURATION_SEC, SAVE_VERSION } from "../state";
import { step } from "../step";
import { seconds } from "../units";
import { migrateSave, runMigrationSteps } from "./migrations";
import type { SaveMigrationStep } from "./migrations";
import { parseSave, serializeSave } from "./save-codec";

const V1_FIXTURE_PATH = resolve(import.meta.dirname, "fixtures/v1-save.json");
const V2_FIXTURE_PATH = resolve(import.meta.dirname, "fixtures/v2-save.json");

function loadV1FixtureJson(): string {
  return readFileSync(V1_FIXTURE_PATH, "utf8");
}

function loadV2FixtureJson(): string {
  return readFileSync(V2_FIXTURE_PATH, "utf8");
}

describe("save codec serialization and v1 fixture", () => {
  it("round-trips an initial GameState losslessly through serializeSave and parseSave", () => {
    const initial = createInitialState(1337);
    const savedAt = 1_734_379_200_123;
    const raw = serializeSave(initial, savedAt);
    const parsed = parseSave(raw);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.version).toBe(SAVE_VERSION);
    expect(parsed.value.savedAt).toBe(savedAt);
    expect(parsed.value.state).toEqual(initial);
  });

  it("migrates v1-save.json cleanly to v2 with veteran tutorial introCompleted and round-trips", () => {
    const fixtureJson = loadV1FixtureJson();
    const parsed = parseSave(fixtureJson);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.version).toBe(SAVE_VERSION);
    expect(parsed.value.state.clock.act).toBe(1);
    expect(parsed.value.state.currencies.dollars).toBe(1840.25);
    expect(parsed.value.state.model.activeModelId).toBe("quill-chat");
    expect(parsed.value.state.editor.hunks).toHaveLength(1);
    expect(parsed.value.state.editor.hunks[0]?.filePath).toBe("src/server/claims/listClaims.ts");
    expect(parsed.value.state.editor.pendingPrBugs).toHaveLength(1);
    expect(parsed.value.state.editor.pendingPrCommitHashes).toEqual(["b7d21f0"]);
    expect(parsed.value.state.prod.coverageDebt).toBe(0.15);
    expect(parsed.value.state.squawk.channels["dm:priya"]?.unreadCount).toBe(1);
    expect(parsed.value.state.squawk.lastRateLimitChatterAtSec).toBe(540);
    expect(parsed.value.state.tutorial.introCompleted).toBe(true);
    expect(parsed.value.state.tutorial.dismissedStepIds).toEqual([]);
    expect(parsed.value.state.story.firedBeatIds).toContain("game_start_emitted");

    const reserialized = serializeSave(parsed.value.state, parsed.value.savedAt);
    const reparsed = parseSave(reserialized);
    expect(reparsed).toEqual(parsed);
  });

  it("migrates v2-save.json cleanly to v3 with dryCueShown=false and round-trips", () => {
    const parsed = parseSave(loadV2FixtureJson());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.version).toBe(SAVE_VERSION);
    expect(parsed.value.state.model.dryCueShown).toBe(false);
    expect(parsed.value.state.currencies.dollars).toBe(1840.25);
    expect(parsed.value.state.tutorial.introCompleted).toBe(true);
    expect(parsed.value.state.tutorial.dismissedStepIds).toEqual(["intro_prompt", "intro_judge"]);
    const reparsed = parseSave(serializeSave(parsed.value.state, parsed.value.savedAt));
    expect(reparsed).toEqual(parsed);
  });

  it("steps cleanly through Tick and Prompt after loading the v1-save.json fixture", () => {
    const parsed = parseSave(loadV1FixtureJson());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const ticked = step(parsed.value.state, { type: "Tick", dt: seconds(0.1) });
    expect(ticked.state.clock.tickCount).toBe(parsed.value.state.clock.tickCount + 1);

    const prompted = step(ticked.state, { type: "Prompt" });
    expect(prompted.events.some((event) => event.type === "CommandRejected")).toBe(false);
    expect(prompted.events.some((event) => event.type === "HunkStreamed")).toBe(true);
    expect(prompted.state.editor.hunks.length).toBeGreaterThan(ticked.state.editor.hunks.length);
  });

  it("rejects non-finite or negative savedAtMs in serializeSave", () => {
    const state = createInitialState(1);
    expect(() => serializeSave(state, Number.NaN)).toThrow(/savedAtMs/);
    expect(() => serializeSave(state, -10)).toThrow(/savedAtMs/);
  });

  it("merges omitted forward-compatible fields from createInitialState(seed)", () => {
    const minimalEnvelope = JSON.stringify({
      version: 1,
      savedAt: 5000,
      state: { rng: { seed: 777 } },
    });
    const parsed = parseSave(minimalEnvelope);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.state).toEqual(createInitialState(777));
  });
});

describe("save codec error boundaries and clamping", () => {
  it("returns invalid_json on malformed JSON input", () => {
    const parsed = parseSave("{not valid json");
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error.kind).toBe("invalid_json");
  });

  it("returns invalid_envelope on bad root shape, version, savedAt, or state", () => {
    const cases: readonly unknown[] = [
      null,
      [],
      "text",
      { version: 0, savedAt: 1, state: {} },
      { version: 1.5, savedAt: 1, state: {} },
      { version: "1", savedAt: 1, state: {} },
      { version: 1, savedAt: -1, state: {} },
      { version: 1, savedAt: Number.NaN, state: {} },
      { version: 1, savedAt: 1, state: null },
      { version: 1, savedAt: 1, state: [] },
    ];
    for (const raw of cases) {
      const result = migrateSave(raw);
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.kind).toBe("invalid_envelope");
    }
  });

  it("returns unsupported_future_version when save version exceeds SAVE_VERSION", () => {
    const raw = JSON.stringify({
      version: 999,
      savedAt: 1000,
      state: createInitialState(1),
    });
    const parsed = parseSave(raw);

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error.kind).toBe("unsupported_future_version");
    if (parsed.error.kind !== "unsupported_future_version") return;
    expect(parsed.error.version).toBe(999);
    expect(parsed.error.maxSupportedVersion).toBe(SAVE_VERSION);
  });

  it("clamps negative balances, out-of-range tokens, flow meter, and dayTimeSec", () => {
    const result = migrateSave({
      version: 1,
      savedAt: 1234.9,
      state: {
        rng: { seed: 42, counter: -5, streams: { editor: -3 } },
        nextEntitySeq: 0,
        clock: {
          elapsedSec: -10,
          dayTimeSec: DAY_DURATION_SEC + 999,
          act: 2,
          careerLevel: "mid",
          tickCount: -1,
        },
        currencies: {
          dollars: -500,
          tokens: 999,
          tokenCap: 25,
          tokenRefillPerSec: -2,
          xp: -10,
          lessons: -3,
        },
        product: { users: -50, arr: -1000, dollarsPerSec: -4 },
        prestige: { lifetimeArr: -9, hops: -2, perks: [] },
        flow: { meter: 2.5, activeRemainingSec: -1, durationSec: -4 },
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { state, savedAt } = result.value;
    expect(savedAt).toBe(1234);
    expect(state.rng.counter).toBe(0);
    expect(state.rng.streams.editor).toBe(0);
    expect(state.nextEntitySeq).toBe(1);
    expect(state.clock.elapsedSec).toBe(0);
    expect(state.clock.dayTimeSec).toBe(DAY_DURATION_SEC);
    expect(state.clock.tickCount).toBe(0);
    expect(state.currencies.dollars).toBe(0);
    expect(state.currencies.tokens).toBe(25);
    expect(state.currencies.tokenRefillPerSec).toBe(0);
    expect(state.currencies.xp).toBe(0);
    expect(state.currencies.lessons).toBe(0);
    expect(state.product).toEqual({ users: 0, arr: 0, dollarsPerSec: 0 });
    expect(state.prestige).toEqual({ lifetimeArr: 0, hops: 0, perks: [] });
    expect(state.flow).toEqual({ meter: 1, activeRemainingSec: 0, durationSec: 0 });
  });

  it("returns corrupt_state on NaN, Infinity, invalid act, or wrong types", () => {
    const base = createInitialState(10);
    const badStates: readonly Record<string, unknown>[] = [
      { ...base, currencies: { ...base.currencies, dollars: Number.NaN } },
      { ...base, currencies: { ...base.currencies, tokens: Number.POSITIVE_INFINITY } },
      { ...base, clock: { ...base.clock, act: 4 } },
      { ...base, clock: { ...base.clock, careerLevel: "staff" } },
      { ...base, rng: { seed: Number.NaN, counter: 0, streams: {} } },
      { ...base, rng: { seed: 1, counter: 0, streams: { bogus: 1 } } },
    ];
    for (const bad of badStates) {
      const result = migrateSave({ version: 1, savedAt: 10, state: bad });
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.kind).toBe("corrupt_state");
    }
  });
});

describe("sequential vN -> vN+1 migration runner", () => {
  it("applies registered migrations in order from v1 to v3", () => {
    const steps: readonly SaveMigrationStep[] = [
      {
        fromVersion: 1,
        toVersion: 2,
        migrate: (state) =>
          ok({ ...state, story: { firedBeatIds: ["v2_beat"], layoffsOccurred: false } }),
      },
      {
        fromVersion: 2,
        toVersion: 3,
        migrate: (state) => ok({ ...state, settings: { easyMode: true } }),
      },
    ];
    const result = runMigrationSteps(
      { version: 1, savedAt: 200, state: { rng: { seed: 9 } } },
      steps,
      3,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.version).toBe(3);
    expect(result.value.state.story.firedBeatIds).toEqual(["v2_beat"]);
    expect(result.value.state.settings.easyMode).toBe(true);
  });

  it("reports missing migration steps and propagates step errors", () => {
    const missing = runMigrationSteps(
      { version: 1, savedAt: 200, state: { rng: { seed: 9 } } },
      [],
      2,
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.kind).toBe("invalid_envelope");

    const failingStep: SaveMigrationStep = {
      fromVersion: 1,
      toVersion: 2,
      migrate: () => err({ kind: "corrupt_state", message: "migration failed" }),
    };
    const failed = runMigrationSteps(
      { version: 1, savedAt: 200, state: { rng: { seed: 9 } } },
      [failingStep],
      2,
    );
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.kind).toBe("corrupt_state");
  });
});
