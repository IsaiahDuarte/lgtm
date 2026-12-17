import { describe, expect, it } from "vitest";
import { hunkCount, ratio, seconds, tokens } from "../units";
import { BUG_TYPE_LIST, BUG_TYPES } from "./bugs";
import { CHARACTERS } from "./characters";
import { ACT1_MILESTONE_COPY, ACT1_UPGRADE_COPY } from "./copy";
import { ACT1_SQUAWK_LINES } from "./dialogue";
import { CORE_TUNING, EVENTS_TUNING } from "./events";
import { ACT1_HUNK_TEMPLATES } from "./hunks";
import { ACT1_MILESTONES } from "./milestones";
import { ACT1_MODELS } from "./models";
import { ACT1_TICKETS } from "./tickets";
import { ACT1_UPGRADES } from "./upgrades";
import { validateContentCatalog } from "./validate";
import type { ContentCatalog } from "./validate";

function makeBaseCatalog(): ContentCatalog {
  return {
    models: ACT1_MODELS,
    bugs: BUG_TYPE_LIST,
    upgrades: ACT1_UPGRADES,
    upgradeCopy: ACT1_UPGRADE_COPY,
    milestones: ACT1_MILESTONES,
    milestoneCopy: ACT1_MILESTONE_COPY,
    tickets: ACT1_TICKETS,
    hunkTemplates: ACT1_HUNK_TEMPLATES,
    squawkLines: ACT1_SQUAWK_LINES,
    characters: CHARACTERS,
    coreTuning: CORE_TUNING,
    eventsTuning: EVENTS_TUNING,
  };
}

describe("content validation edge-case rules", () => {
  it("catches invalid models, bug logs, practice refs, milestone refs, tickets, and characters", () => {
    const base = makeBaseCatalog();
    const broken: ContentCatalog = {
      ...base,
      models: [
        {
          ...ACT1_MODELS[0],
          id: "m-bad",
          bugChance: ratio(1),
          unlockCostDollars: ACT1_MODELS[0].unlockCostDollars,
        },
      ],
      bugs: [
        {
          ...BUG_TYPES.hallucinated_import,
          errorCode: "DUP_ERR",
          ciCatch: { mode: "sometimes", chance: ratio(0.5) },
          practiceCatchers: ["linter"],
          incidentLogLines: ["missing code line"],
        },
        { ...BUG_TYPES.off_by_one, errorCode: "DUP_ERR" },
      ],
      upgrades: [
        {
          ...ACT1_UPGRADES[0],
          id: "u-bad-ref",
          prerequisiteId: "nonexistent",
          unlocksModelId: "nope",
          maxLevel: 0,
        },
        { ...ACT1_UPGRADES[0], id: "u-bad-cost", unlocksModelId: "m-bad", baseCost: 999 },
      ],
      upgradeCopy: {},
      milestones: [
        {
          id: "ms-bad",
          act: 1,
          condition: { kind: "model_unlocked", modelId: "missing-model" },
          rewardDollars: ACT1_MODELS[0].unlockCostDollars,
        },
      ],
      milestoneCopy: {},
      tickets: [{ ...ACT1_TICKETS[0], id: "t-bad", hunksRequired: hunkCount(0), tags: [] }],
      hunkTemplates: [{ ...ACT1_HUNK_TEMPLATES[0], id: "ht-novar", bugVariants: [] }],
      characters: { dana: { displayName: "", role: "" } },
    };

    const errors = validateContentCatalog(broken);
    const expectedFragments = [
      "Duplicate bug errorCode",
      "too few incidentLogLines",
      "is not a practice",
      'prerequisite "nonexistent" not found',
      'unknown model "nope"',
      "does not match model unlockCostDollars",
      "Missing UpgradeCopyDef",
      "rewardDollars must be > 0",
      "references unknown model",
      "hunksRequired must be >= 1",
      "needs >= 1 bugVariant",
      "missing displayName or role",
    ];
    for (const fragment of expectedFragments) {
      expect(errors.some((e) => e.includes(fragment))).toBe(true);
    }
  });

  it("validates beat trigger consistency, contiguous beat orders, ticket-tag matches, and story ticket counts", () => {
    const base = makeBaseCatalog();
    const brokenBeatsAndTags: ContentCatalog = {
      ...base,
      tickets: [{ ...ACT1_TICKETS[0], id: "t-unmatched", tags: ["config"], isFiller: true }],
      hunkTemplates: [{ ...ACT1_HUNK_TEMPLATES[0], id: "ht-only-ui", tags: ["ui"] }],
      squawkLines: [
        {
          ...ACT1_SQUAWK_LINES[0],
          id: "sq-b1",
          trigger: { kind: "game_start" },
          beatId: "bad-beat",
          order: 1,
        },
        {
          ...ACT1_SQUAWK_LINES[0],
          id: "sq-b2",
          trigger: { kind: "first_ship" },
          beatId: "bad-beat",
          order: 3,
        },
        {
          ...ACT1_SQUAWK_LINES[0],
          id: "sq-b3",
          trigger: { kind: "first_ship" },
          beatId: "single-ok",
        },
      ],
    };

    const errors = validateContentCatalog(brokenBeatsAndTags, { requireAct1Completeness: true });
    expect(errors.some((e) => e.includes("mixes mismatched triggers"))).toBe(true);
    expect(errors.some((e) => e.includes("contiguous order 1..2"))).toBe(true);
    expect(errors.some((e) => e.includes("tags match no hunk template"))).toBe(true);
    expect(errors.some((e) => e.includes("story tickets (found 0)"))).toBe(true);
  });

  it("validates review minSkimDurationSec bounds against > 0 and <= baseSkimDurationSec", () => {
    const base = makeBaseCatalog();
    const zeroMin: ContentCatalog = {
      ...base,
      coreTuning: {
        ...CORE_TUNING,
        review: { ...CORE_TUNING.review, minSkimDurationSec: seconds(0) },
      },
    };
    expect(
      validateContentCatalog(zeroMin).some((e) => e.includes("minSkimDurationSec must be > 0")),
    ).toBe(true);

    const aboveBase: ContentCatalog = {
      ...base,
      coreTuning: {
        ...CORE_TUNING,
        review: {
          ...CORE_TUNING.review,
          minSkimDurationSec: seconds(2),
          baseSkimDurationSec: seconds(1),
        },
      },
    };
    expect(
      validateContentCatalog(aboveBase).some((e) =>
        e.includes("minSkimDurationSec must be <= baseSkimDurationSec"),
      ),
    ).toBe(true);

    const zeroBase: ContentCatalog = {
      ...base,
      coreTuning: {
        ...CORE_TUNING,
        review: { ...CORE_TUNING.review, baseSkimDurationSec: seconds(0) },
      },
    };
    expect(
      validateContentCatalog(zeroBase).some((e) => e.includes("baseSkimDurationSec must be > 0")),
    ).toBe(true);

    const negAiCost: ContentCatalog = {
      ...base,
      coreTuning: {
        ...CORE_TUNING,
        review: { ...CORE_TUNING.review, aiReviewTokenCost: tokens(-1) },
      },
    };
    expect(
      validateContentCatalog(negAiCost).some((e) => e.includes("aiReviewTokenCost must be >= 0")),
    ).toBe(true);
  });

  it("rejects Squawk lines with unsupplied trigger vars, unreplaced placeholders, or dangling attachment pointers", () => {
    const base = makeBaseCatalog();
    const badDialogue: ContentCatalog = {
      ...base,
      squawkLines: [
        {
          ...ACT1_SQUAWK_LINES[0],
          id: "sq-bad-trigger-var",
          trigger: { kind: "game_start" },
          maskedText: "Hello {{missingVar}}!",
          vars: ["missingVar"],
        },
        {
          ...ACT1_SQUAWK_LINES[0],
          id: "sq-bad-pointer",
          trigger: { kind: "golden_prompt_dm" },
          maskedText: "Psst. Paste this 👇",
        },
        {
          ...ACT1_SQUAWK_LINES[0],
          id: "sq-bad-mustache",
          trigger: { kind: "game_start" },
          maskedText: "Broken {{not-valid-key}} token",
        },
      ],
    };
    const errors = validateContentCatalog(badDialogue);
    expect(errors.some((e) => e.includes('not supplied by trigger "game_start"'))).toBe(true);
    expect(errors.some((e) => e.includes("missing attachment/pointer"))).toBe(true);
    expect(errors.some((e) => e.includes('unreplaced "{{...}}" placeholder'))).toBe(true);
  });
});
