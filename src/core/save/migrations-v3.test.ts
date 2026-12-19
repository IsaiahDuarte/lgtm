import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { step } from "../step";
import { seconds } from "../units";
import { parseSave, serializeSave } from "./save-codec";

const V2_TURBO_ACTIVE_PATH = resolve(import.meta.dirname, "fixtures/v2-turbo-active.json");
const V2_TURBO_BOTH_PATH = resolve(import.meta.dirname, "fixtures/v2-turbo-and-reasoning.json");

describe("V7 silent v2 -> v3 save migration", () => {
  it("silently maps v2-turbo-active.json to Mainframe with zero currency change and zero first-tick notices", () => {
    const parsed = parseSave(readFileSync(V2_TURBO_ACTIVE_PATH, "utf8"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { state } = parsed.value;
    expect(parsed.value.version).toBe(4);
    expect(state.model.activeModelId).toBe("quill-3-reasoning");
    expect(state.model.unlockedModelIds).toContain("quill-3-reasoning");
    expect(state.model.unlockedModelIds).not.toContain("quill-2-turbo");
    expect(state.model.availableModelIds).toContain("quill-3-reasoning");
    expect(state.model.availableModelIds).not.toContain("quill-2-turbo");
    expect(state.model.dryCueShown).toBe(false);
    expect(state.upgrades.tools["quill_3_reasoning"]).toBe(1);
    expect(state.upgrades.tools["quill_2_turbo"]).toBeUndefined();
    expect(state.currencies.dollars).toBe(12345.5);
    expect(state.currencies.tokens).toBe(42);
    expect(state.currencies.xp).toBe(810);
    expect(state.currencies.lessons).toBe(24);
    expect(state.squawk.activeBanners).toEqual([]);

    const firstTick = step(state, { type: "Tick", dt: seconds(0.1) });
    expect(firstTick.events).toEqual([]);
    expect(firstTick.state.squawk.activeBanners).toEqual([]);

    const reparsed = parseSave(serializeSave(state, parsed.value.savedAt));
    expect(reparsed).toEqual(parsed);
  });

  it("silently dedupes v2-turbo-and-reasoning.json with no refund and zero first-tick notices", () => {
    const parsed = parseSave(readFileSync(V2_TURBO_BOTH_PATH, "utf8"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { state } = parsed.value;
    expect(parsed.value.version).toBe(4);
    expect(state.model.activeModelId).toBe("quill-3-reasoning");
    expect(state.model.unlockedModelIds.filter((id) => id === "quill-3-reasoning")).toHaveLength(1);
    expect(state.model.availableModelIds.filter((id) => id === "quill-3-reasoning")).toHaveLength(
      1,
    );
    expect(state.model.unlockedModelIds).not.toContain("quill-2-turbo");
    expect(state.model.dryCueShown).toBe(false);
    expect(state.upgrades.tools["quill_3_reasoning"]).toBe(1);
    expect(state.upgrades.tools["quill_2_turbo"]).toBeUndefined();
    expect(state.currencies.dollars).toBe(88888);
    expect(state.currencies.tokens).toBe(65);
    expect(state.currencies.xp).toBe(1950);
    expect(state.currencies.lessons).toBe(41);

    const firstTick = step(state, { type: "Tick", dt: seconds(0.1) });
    expect(firstTick.events).toEqual([]);
    expect(firstTick.state.squawk.activeBanners).toEqual([]);
  });
});
