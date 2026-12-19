import { describe, expect, it } from "vitest";
import { createInitialState, SAVE_VERSION } from "./state";

describe("GameState initialization", () => {
  it("exports SAVE_VERSION 3 and creates a deterministic Act 1 junior state", () => {
    expect(SAVE_VERSION).toBe(3);

    const a = createInitialState(12345);
    const b = createInitialState(12345);

    expect(a).toEqual(b);
    expect(a.rng.seed).toBe(12345);
    expect(a.nextEntitySeq).toBe(1);
    expect(a.clock.act).toBe(1);
    expect(a.clock.careerLevel).toBe("junior");
    expect(a.model.activeModelId).toBe("tab-complete");
    expect(a.model.availableModelIds).toEqual(["tab-complete"]);
    expect(a.model.unlockedModelIds).toEqual(["tab-complete"]);
    expect(a.prestige.hops).toBe(0);
    expect(a.prestige.perks).toEqual([]);
    expect(a.product.users).toBe(0);
    expect(a.events.lastIncidentAtSec).toBeNull();
    expect(a.squawk.lastCalmBannerAtSec).toBeNull();
    expect(a.squawk.roster.priya).toBe("online");
    expect(a.story).toEqual({
      firedBeatIds: [],
      layoffsOccurred: false,
      layoffBlitzTicketsShipped: 0,
    });
    expect(a.jobHopOffer).toBeNull();
    expect(a.settings).toEqual({ easyMode: false });
  });

  it("produces a plain JSON-serializable state with lossless round-trip", () => {
    const initial = createInitialState(99);
    const roundTripped: unknown = JSON.parse(JSON.stringify(initial));

    expect(roundTripped).toEqual(initial);
  });
});
