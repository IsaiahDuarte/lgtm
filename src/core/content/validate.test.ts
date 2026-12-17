import { describe, expect, it } from "vitest";
import { BUG_TYPE_LIST } from "./bugs";
import { CHARACTERS } from "./characters";
import { ACT1_MILESTONE_COPY, ACT1_UPGRADE_COPY } from "./copy";
import { ACT1_SQUAWK_LINES } from "./dialogue";
import { CORE_TUNING, EVENTS_TUNING } from "./events";
import { ACT1_HUNK_TEMPLATES } from "./hunks";
import { ACT1_MILESTONES } from "./milestones";
import { ACT1_MODELS } from "./models";
import type { HunkTemplateDef, SquawkLineDef, SquawkTrigger, TicketDef } from "./schemas";
import { ACT1_TICKETS } from "./tickets";
import { ACT1_UPGRADES } from "./upgrades";
import { validateContent, validateContentCatalog } from "./validate";
import type { ContentCatalog } from "./validate";
import { arr, hunkCount, ratio, seconds, users } from "../units";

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

describe("content validation (§5 rules + Act 1 completeness)", () => {
  it("passes on current Act 1 tables in placeholder mode and flags missing Act 1 completeness", () => {
    expect(validateContent()).toEqual([]);
    const completenessErrors = validateContent({ requireAct1Completeness: true });
    const ticketCount: number = ACT1_TICKETS.length;
    if (ticketCount < 15) {
      expect(completenessErrors.length).toBeGreaterThan(0);
    } else {
      expect(completenessErrors).toEqual([]);
    }
  });

  it("passes requireAct1Completeness: true on a complete synthetic Act 1 catalog", () => {
    const tickets: TicketDef[] = Array.from({ length: 15 }, (_, idx) => ({
      ...ACT1_TICKETS[0],
      id: `t-syn-${String(idx + 1)}`,
      number: idx + 1,
      baseUsersReward: users(10),
      baseArrReward: arr(1000),
      hunksRequired: hunkCount(2),
    }));
    const templates: HunkTemplateDef[] = Array.from({ length: 30 }, (_, idx) => {
      const bugType = BUG_TYPE_LIST[idx % BUG_TYPE_LIST.length]?.bugType ?? "null_check";
      return {
        ...ACT1_HUNK_TEMPLATES[0],
        id: `ht-syn-${String(idx + 1)}`,
        bugVariants: [{ ...ACT1_HUNK_TEMPLATES[0].bugVariants[0], bugType }],
      };
    });
    const triggers: readonly SquawkTrigger[] = [
      { kind: "game_start" },
      { kind: "first_ship" },
      { kind: "first_bug_caught" },
      { kind: "first_pr_bounced" },
      { kind: "model_drop", modelId: "quill-chat" },
      { kind: "incident_start", scripted: true },
      { kind: "incident_resolved" },
      { kind: "milestone" },
      { kind: "deploy_clean" },
      { kind: "deploy_buggy" },
      { kind: "rate_limited" },
      { kind: "flow_activated" },
      { kind: "golden_prompt_dm" },
      { kind: "perf_review_act1" },
    ];
    const squawkLines: SquawkLineDef[] = triggers.map((trigger, idx) => ({
      id: `sq-syn-${String(idx + 1)}`,
      act: 1,
      channelId: "general",
      sender: "dana",
      maskedText: "Synthetic line",
      isBannerWorthy: false,
      priority: "normal",
      trigger,
    }));

    const errors = validateContentCatalog(
      { ...makeBaseCatalog(), tickets, hunkTemplates: templates, squawkLines },
      { requireAct1Completeness: true },
    );
    expect(errors).toEqual([]);
  });

  it("catches duplicate IDs, prerequisite cycles, word-count violations, grawlix rules, and bad slots", () => {
    const base = makeBaseCatalog();
    const broken: ContentCatalog = {
      ...base,
      upgrades: [
        { ...ACT1_UPGRADES[0], id: "cyc_a", prerequisiteId: "cyc_b", baseCost: 0, costGrowth: 0.5 },
        { ...ACT1_UPGRADES[1], id: "cyc_b", prerequisiteId: "cyc_a" },
        { ...ACT1_UPGRADES[0], id: "dup_u" },
        { ...ACT1_UPGRADES[0], id: "dup_u" },
      ],
      upgradeCopy: {
        cyc_a: {
          name: "Way Too Many Words",
          effectText: "This effect text clearly exceeds six words limit",
          flavorLine: "",
        },
        cyc_b: { name: "Valid", effectText: "Valid effect", flavorLine: "ok" },
      },
      hunkTemplates: [
        {
          id: "ht-bad",
          filePathTemplate: "src/{{unknownSlot}}.ts",
          act: 1,
          tags: ["api"],
          cleanLines: [{ kind: "add", text: "const x = 1;" }],
          bugVariants: [{ bugType: "stub", lineIndex: 9, buggyText: "bad", tell: "" }],
        },
      ],
      squawkLines: [
        {
          id: "sq-bad",
          act: 1,
          channelId: "eng",
          sender: "dana",
          maskedText: "Hello {{undeclared}}",
          uncensoredText: "Hello {{undeclared}}",
          vars: ["unused"],
          isBannerWorthy: false,
          priority: "normal",
          trigger: { kind: "game_start" },
        },
      ],
      eventsTuning: {
        ...EVENTS_TUNING,
        goldenPrompt: {
          ...EVENTS_TUNING.goldenPrompt,
          minIntervalSec: seconds(200),
          maxIntervalSec: seconds(100),
        },
        incident: {
          ...EVENTS_TUNING.incident,
          decoyLogLines: ["INFO [ERR_NULL_DEREF] leaked code"],
          mttrTiers: [
            {
              tier: "S",
              maxMttrSec: seconds(20),
              lessonsReward: EVENTS_TUNING.incident.mttrTiers[0].lessonsReward,
              xpReward: EVENTS_TUNING.incident.mttrTiers[0].xpReward,
              userLossMultiplier: 0.25,
            },
            {
              tier: "A",
              maxMttrSec: seconds(10),
              lessonsReward: EVENTS_TUNING.incident.mttrTiers[1].lessonsReward,
              xpReward: EVENTS_TUNING.incident.mttrTiers[1].xpReward,
              userLossMultiplier: 0.5,
            },
            {
              tier: "B",
              maxMttrSec: seconds(30),
              lessonsReward: EVENTS_TUNING.incident.mttrTiers[2].lessonsReward,
              xpReward: EVENTS_TUNING.incident.mttrTiers[2].xpReward,
              userLossMultiplier: 0.75,
            },
            {
              tier: "C",
              maxMttrSec: seconds(40),
              lessonsReward: EVENTS_TUNING.incident.mttrTiers[3].lessonsReward,
              xpReward: EVENTS_TUNING.incident.mttrTiers[3].xpReward,
              userLossMultiplier: 1,
            },
          ],
        },
      },
      coreTuning: {
        ...CORE_TUNING,
        pipeline: {
          ...CORE_TUNING.pipeline,
          baseCiCoverage: ratio(0.95),
          maxCiCoverage: ratio(0.2),
        },
      },
    };

    const errors = validateContentCatalog(broken);
    for (const msg of [
      "Duplicate upgrade id",
      "prerequisite cycle",
      "name exceeds 2 words",
      "effectText exceeds 6 words",
      "unknown slot",
      "undeclared var",
      "unused var",
      "grawlix",
      "Decoy log line",
      "maxMttrSec",
    ]) {
      expect(errors.some((e) => e.includes(msg))).toBe(true);
    }
  });
});
