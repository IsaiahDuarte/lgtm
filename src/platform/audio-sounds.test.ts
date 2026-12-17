import { describe, expect, it } from "vitest";
import type { DomainEvent } from "../core/events";
import { SOUND_PATCHES, variationUnit } from "./audio-sounds";
import type { SoundActionName, SoundCue, SoundKey } from "./audio-sounds";

const EVENT_KEYS = [
  "HunkStreamed",
  "HunkAccepted",
  "CommitLanded",
  "BugCaught",
  "TicketShipped",
  "PrBounced",
  "IncidentTriggered",
  "FlowStateActivated",
  "GoldenPromptActivated",
  "UpgradePurchased",
] as const satisfies readonly DomainEvent["type"][];

const ACTION_KEYS = ["keyClack", "uiTap"] as const satisfies readonly SoundActionName[];

function cueFor(key: SoundKey): SoundCue | undefined {
  return SOUND_PATCHES[key];
}

describe("SOUND_PATCHES", () => {
  it("maps every expected event and action to a playable cue", () => {
    for (const key of [...EVENT_KEYS, ...ACTION_KEYS]) {
      const cue = cueFor(key);
      expect(cue, key).toBeDefined();
      expect(typeof cue?.patch).toBe("function");
    }
  });

  it("only contains known keys with valid channels", () => {
    const known: readonly string[] = [...EVENT_KEYS, ...ACTION_KEYS];
    for (const [key, cue] of Object.entries(SOUND_PATCHES)) {
      expect(known).toContain(key);
      expect(["keyboard", "sfx"]).toContain(cue.channel);
      expect(typeof cue.patch).toBe("function");
    }
  });

  it("routes streamed lines and key clacks to the keyboard channel", () => {
    expect(cueFor("HunkStreamed")?.channel).toBe("keyboard");
    expect(cueFor("keyClack")?.channel).toBe("keyboard");
    expect(cueFor("IncidentTriggered")?.channel).toBe("sfx");
  });

  it("stays silent for events without a cue", () => {
    expect(cueFor("TipDismissed")).toBeUndefined();
  });
});

describe("variationUnit", () => {
  it("is deterministic and stays inside [0, 1)", () => {
    for (let seed = -50; seed < 500; seed += 7) {
      const value = variationUnit(seed);
      expect(value).toBe(variationUnit(seed));
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("varies across seeds and salts", () => {
    const values = new Set(Array.from({ length: 64 }, (_, seed) => variationUnit(seed)));
    expect(values.size).toBeGreaterThan(60);
    expect(variationUnit(3, 1)).not.toBe(variationUnit(3, 2));
  });

  it("treats non-finite seeds as zero", () => {
    expect(variationUnit(Number.NaN)).toBe(variationUnit(0));
    expect(variationUnit(Number.POSITIVE_INFINITY)).toBe(variationUnit(0));
  });
});
