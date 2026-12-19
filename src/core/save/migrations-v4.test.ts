import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createInitialState, SAVE_VERSION } from "../state";
import { step } from "../step";
import { seconds } from "../units";
import { parseSave, serializeSave } from "./save-codec";
import { validateV9Section } from "./validate-v9";

const V3_FIXTURE_PATH = resolve(import.meta.dirname, "fixtures/v3-save.json");

describe("V9 silent v3 -> v4 save migration and validation", () => {
  it("silently migrates v3-save.json to v4 with zero currency/upgrade loss and pre-filled Era 2 seats", () => {
    const parsed = parseSave(readFileSync(V3_FIXTURE_PATH, "utf8"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { state } = parsed.value;
    expect(parsed.value.version).toBe(SAVE_VERSION);
    expect(state.clock.act).toBe(2);
    expect(state.currencies.dollars).toBe(42500.5);
    expect(state.currencies.tokens).toBe(38);
    expect(state.currencies.xp).toBe(1420);
    expect(state.currencies.lessons).toBe(19);
    expect(state.model.activeModelId).toBe("quill-agent");

    // Sensible V9 Era 2 defaults hydrated from owned Teraflop tiers
    expect(state.v9.promptLatchActive).toBe(false);
    expect(state.v9.collapsedBoilerplateReview).toBe(true);
    expect(state.v9.org.seats).toHaveLength(2);
    expect(state.v9.org.seats[0]?.tier).toBe("workhorse");
    expect(state.v9.org.seats[1]?.tier).toBe("fast");

    // Zero first-tick notices or side effects
    const firstTick = step(state, { type: "Tick", dt: seconds(0.1) });
    expect(firstTick.state.squawk.activeBanners).toEqual([]);

    // Lossless round-trip
    const reparsed = parseSave(serializeSave(state, parsed.value.savedAt));
    expect(reparsed).toEqual(parsed);
  });

  it("migrates Act 3 v3 saves to 8-seat Org Map pre-filled from owned tiers", () => {
    const rawV3Act3 = JSON.stringify({
      version: 3,
      savedAt: 1_765_930_000_000,
      state: {
        rng: { seed: 777 },
        clock: { act: 3, careerLevel: "senior", elapsedSec: 1800, dayTimeSec: 0, tickCount: 100 },
        model: {
          activeModelId: "quill-swarm",
          availableModelIds: [
            "tab-complete",
            "quill-chat",
            "quill-agent",
            "quill-3-reasoning",
            "quill-swarm",
          ],
          unlockedModelIds: [
            "tab-complete",
            "quill-chat",
            "quill-agent",
            "quill-3-reasoning",
            "quill-swarm",
          ],
          dryCueShown: true,
        },
        story: {
          firedBeatIds: ["game_start_emitted"],
          layoffsOccurred: true,
          layoffBlitzTicketsShipped: 0,
        },
      },
    });
    const parsed = parseSave(rawV3Act3);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.version).toBe(4);
    expect(parsed.value.state.v9.org.seats).toHaveLength(8);
    expect(parsed.value.state.v9.org.seats[0]?.tier).toBe("flagship");
    expect(parsed.value.state.v9.org.seats[1]?.tier).toBe("heavy");
  });

  it("clamps and sanitizes garbled v9 payloads without failing save load", () => {
    const defaults = createInitialState(11).v9;
    const sanitized = validateV9Section(
      {
        promptLatchActive: "yes",
        teach: {
          priyaTrust: 999,
          priyaCaughtCount: -5,
          catchesByBugType: { null_check: 3.7, bad: 5 },
        },
        org: { routing: { risky: "bogus", boilerplate: "ship_it" }, fineTuneLevel: -2 },
        endless: { activeSquadIndex: 99 },
      },
      defaults,
    );
    expect(sanitized.promptLatchActive).toBe(false);
    expect(sanitized.teach.priyaTrust).toBe(100);
    expect(sanitized.teach.priyaCaughtCount).toBe(0);
    expect(sanitized.teach.catchesByBugType.null_check).toBe(3);
    expect(sanitized.org.routing.risky).toBe("gatekeeper");
    expect(sanitized.org.routing.boilerplate).toBe("ship_it");
    expect(sanitized.org.fineTuneLevel).toBe(0);
    expect(sanitized.endless.activeSquadIndex).toBe(0);
  });
});
