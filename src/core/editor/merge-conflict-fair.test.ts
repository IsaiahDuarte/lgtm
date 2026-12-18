import { describe, expect, it } from "vitest";
import { BUG_TYPE_LIST } from "../content/bugs";
import {
  ALL_HUNK_TEMPLATES,
  ALL_MODELS,
  ALL_SQUAWK_LINES,
  ALL_TICKETS,
  ALL_UPGRADES,
  ALL_UPGRADE_COPY,
} from "../content/catalog";
import { CHARACTERS } from "../content/characters";
import { ACT1_MILESTONE_COPY } from "../content/copy";
import { CORE_TUNING, EVENTS_TUNING } from "../content/events";
import { MERGE_CONFLICT_TEMPLATES } from "../content/merge-conflicts";
import { ACT1_MILESTONES } from "../content/milestones";
import { validateContentCatalog } from "../content/validate";
import { parseSave, serializeSave } from "../save/save-codec";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { maybeTriggerSwarmConflict } from "./merge-conflict";

describe("Phase 4 fair skill-read Merge Conflicts", () => {
  it("populates hint, contextBefore, and contextAfter on spawned conflicts and round-trips saves", () => {
    let spawnedState: GameState | null = null;
    for (let seed = 1; seed <= 80; seed += 1) {
      const base = createInitialState(seed);
      const swarmState: GameState = {
        ...base,
        clock: { ...base.clock, act: 3, careerLevel: "senior" },
        model: {
          ...base.model,
          activeModelId: "quill-swarm",
          unlockedModelIds: ["tab-complete", "quill-swarm"],
          availableModelIds: ["tab-complete", "quill-swarm"],
        },
        swarmLaneCount: 3,
      };
      const res = maybeTriggerSwarmConflict(swarmState, [0, 1]);
      if (res.state.mergeConflict !== null) {
        spawnedState = res.state;
        break;
      }
    }

    expect(spawnedState).not.toBeNull();
    const conflict = spawnedState?.mergeConflict;
    expect(conflict).toBeDefined();
    if (spawnedState === null || conflict === null || conflict === undefined) return;

    expect((conflict.hint ?? "").trim().length).toBeGreaterThan(10);
    expect(conflict.contextBefore?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(conflict.contextAfter?.length ?? 0).toBeGreaterThanOrEqual(2);

    const parsed = parseSave(serializeSave(spawnedState, 1_700_000_001));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.state.mergeConflict).toEqual(conflict);
    }
  });

  it("requires non-empty hint and >=2 context lines in V1 content validation", () => {
    const errors = validateContentCatalog(
      {
        models: ALL_MODELS,
        bugs: BUG_TYPE_LIST,
        upgrades: ALL_UPGRADES,
        upgradeCopy: ALL_UPGRADE_COPY,
        milestones: ACT1_MILESTONES,
        milestoneCopy: ACT1_MILESTONE_COPY,
        tickets: ALL_TICKETS,
        hunkTemplates: ALL_HUNK_TEMPLATES,
        squawkLines: ALL_SQUAWK_LINES,
        characters: CHARACTERS,
        coreTuning: CORE_TUNING,
        eventsTuning: EVENTS_TUNING,
        mergeConflicts: [
          {
            ...MERGE_CONFLICT_TEMPLATES[0],
            hint: "   ",
            contextBefore: ["only one"],
            contextAfter: [],
          },
        ],
      },
      { requireV1Completeness: true },
    );
    expect(errors.some((e) => e.includes("non-empty spec hint"))).toBe(true);
    expect(errors.some((e) => e.includes("contextBefore"))).toBe(true);
    expect(errors.some((e) => e.includes("contextAfter"))).toBe(true);
  });
});
