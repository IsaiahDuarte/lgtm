import { describe, expect, it } from "vitest";
import { BUG_TYPE_LIST, BUG_TYPES, getBugTypeDef } from "./bugs";
import { CHARACTERS } from "./characters";
import { ACT1_MILESTONE_COPY, ACT1_UPGRADE_COPY } from "./copy";
import { ACT1_SQUAWK_LINES } from "./dialogue";
import { CORE_TUNING, EVENTS_TUNING } from "./events";
import { ACT1_HUNK_TEMPLATES } from "./hunks";
import { ACT1_MILESTONES, getAct1Milestone } from "./milestones";
import { ACT1_MODELS, getAct1Model } from "./models";
import type {
  HunkTemplateDef,
  PracticeCatcherId,
  SquawkLineDef,
  TicketDomainSlots,
} from "./schemas";
import { ACT1_TICKETS } from "./tickets";
import type { MttrTierDef } from "./tuning-schemas";
import { ACT1_UPGRADES, getAct1Upgrade } from "./upgrades";
import type { Act1PracticeId } from "./upgrades";
import { ACT1_PRACTICE_UPGRADES } from "./upgrades-practices";
import { ACT1_SKILL_UPGRADES } from "./upgrades-skills";
import { ACT1_TOOL_UPGRADES } from "./upgrades-tools";

const VALID_SLOT_KEYS = {
  entity: true,
  entityType: true,
  entityPlural: true,
  field: true,
  route: true,
  component: true,
  fnName: true,
} as const satisfies Readonly<Record<keyof TicketDomainSlots, true>>;

const PLACEHOLDER_REGEX = /\{\{([a-zA-Z0-9_]+)\}\}/g;

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function extractPlaceholders(text: string): readonly string[] {
  return Array.from(text.matchAll(PLACEHOLDER_REGEX), (match) => match[1] ?? "");
}

describe("Act 1 content tables and §5 validation", () => {
  it("resolves Act 1 models by id with an exact 3x Quill Chat stream speed jump", () => {
    const tabComplete = getAct1Model("tab-complete");
    const quillChat = getAct1Model("quill-chat");

    expect(ACT1_MODELS).toHaveLength(2);
    expect(tabComplete?.linesPerHunk).toBe(1);
    expect(quillChat?.linesPerHunk).toBe(5);
    expect(
      tabComplete !== undefined && quillChat !== undefined
        ? tabComplete.streamDurationSec / quillChat.streamDurationSec
        : 0,
    ).toBe(3);
    expect(getAct1Model("nonexistent-model")).toBeUndefined();
  });

  it("defines all 10 canonical bug types with triage logs, escape rules, and clean decoy isolation", () => {
    expect(BUG_TYPE_LIST).toHaveLength(10);
    const errorCodes = BUG_TYPE_LIST.map((def) => def.errorCode);
    expect(new Set(errorCodes).size).toBe(10);

    for (const def of BUG_TYPE_LIST) {
      expect(getBugTypeDef(def.bugType)).toBe(def);
      expect(def.errorCode.length).toBeGreaterThan(0);
      expect(def.incidentSummary.length).toBeGreaterThan(0);
      expect(def.incidentLogLines.length).toBeGreaterThanOrEqual(
        EVENTS_TUNING.incident.triageRequiredMatches,
      );
      for (const line of def.incidentLogLines) {
        expect(line).toContain(def.errorCode);
      }
      for (const practiceId of def.practiceCatchers) {
        const asAct1Practice: Act1PracticeId = practiceId satisfies PracticeCatcherId;
        expect(getAct1Upgrade(asAct1Practice)?.category).toBe("practices");
      }
    }

    for (const decoy of EVENTS_TUNING.incident.decoyLogLines) {
      for (const code of errorCodes) {
        expect(decoy).not.toContain(code);
      }
    }

    expect(BUG_TYPES.hallucinated_import.escape).toEqual({ kind: "never_ships" });
    expect(BUG_TYPES.deleted_tests.escape).toEqual({ kind: "coverage_debt" });
    expect(BUG_TYPES.deleted_tests.dropsCoverageOnEscape).toBeGreaterThan(0);
    expect(BUG_TYPES.stub.escape).toEqual({ kind: "bug_ticket" });
    expect(BUG_TYPES.n_plus_one.escape).toEqual({ kind: "threshold_incident", minUsers: 500 });
    expect(BUG_TYPES.n_plus_one.requiresSeniorReview).toBe(true);
  });

  it("combines tool, skill, and practice tables with unique ids and valid prerequisites", () => {
    expect(ACT1_UPGRADES.length).toBe(
      ACT1_TOOL_UPGRADES.length + ACT1_SKILL_UPGRADES.length + ACT1_PRACTICE_UPGRADES.length,
    );
    const ids = new Set(ACT1_UPGRADES.map((upgrade) => upgrade.id));
    expect(ids.size).toBe(ACT1_UPGRADES.length);
    expect(getAct1Upgrade("unknown_upgrade")).toBeUndefined();

    for (const upgrade of ACT1_UPGRADES) {
      expect(getAct1Upgrade(upgrade.id)).toBe(upgrade);
      expect(upgrade.baseCost).toBeGreaterThan(0);
      expect(upgrade.costGrowth).toBeGreaterThanOrEqual(1);
      expect(upgrade.maxLevel).toBeGreaterThanOrEqual(1);

      if (upgrade.prerequisiteId !== undefined) {
        expect(upgrade.prerequisiteId).not.toBe(upgrade.id);
        expect(getAct1Upgrade(upgrade.prerequisiteId)).toBeDefined();
      }
      if (upgrade.unlocksModelId !== undefined) {
        const model = getAct1Model(upgrade.unlocksModelId);
        expect(model).toBeDefined();
        expect(upgrade.baseCost).toBe(model?.unlockCostDollars);
      }
    }
  });

  it("keeps milestone ids unique and model milestone references valid", () => {
    const ids = new Set(ACT1_MILESTONES.map((milestone) => milestone.id));
    expect(ids.size).toBe(ACT1_MILESTONES.length);
    expect(getAct1Milestone("m_unknown")).toBeUndefined();

    for (const milestone of ACT1_MILESTONES) {
      expect(getAct1Milestone(milestone.id)).toBe(milestone);
      expect(milestone.rewardDollars).toBeGreaterThan(0);
      if (milestone.condition.kind === "model_unlocked") {
        expect(getAct1Model(milestone.condition.modelId)).toBeDefined();
      }
    }
  });

  it("validates upgrade copy word counts, milestone copy, and Squawk character metadata", () => {
    for (const upgrade of ACT1_UPGRADES) {
      const copy = ACT1_UPGRADE_COPY[upgrade.id];
      expect(wordCount(copy.name)).toBeLessThanOrEqual(2);
      expect(wordCount(copy.effectText)).toBeLessThanOrEqual(6);
      expect(copy.flavorLine.length).toBeGreaterThan(0);
    }

    for (const milestone of ACT1_MILESTONES) {
      const copy = ACT1_MILESTONE_COPY[milestone.id];
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.toastText.length).toBeGreaterThan(0);
    }

    for (const character of Object.values(CHARACTERS)) {
      expect(character.displayName.length).toBeGreaterThan(0);
      expect(character.role.length).toBeGreaterThan(0);
    }
  });

  it("validates tickets and hunk templates (3-10 lines, in-range lineIndex, valid slots)", () => {
    const ticketIds = new Set(ACT1_TICKETS.map((ticket) => ticket.id));
    expect(ticketIds.size).toBe(ACT1_TICKETS.length);
    for (const ticket of ACT1_TICKETS) {
      expect(ticket.commitSubject.length).toBeGreaterThan(0);
      expect(ticket.tags.length).toBeGreaterThan(0);
    }

    const templates: readonly HunkTemplateDef[] = ACT1_HUNK_TEMPLATES;
    const templateIds = new Set(templates.map((template) => template.id));
    expect(templateIds.size).toBe(templates.length);

    for (const template of templates) {
      expect(template.tags.length).toBeGreaterThan(0);
      expect(template.cleanLines.length).toBeGreaterThanOrEqual(3);
      expect(template.cleanLines.length).toBeLessThanOrEqual(10);
      expect(template.bugVariants.length).toBeGreaterThanOrEqual(1);

      const textsToScan: string[] = [
        template.filePathTemplate,
        ...template.cleanLines.map((line) => line.text),
      ];

      for (const variant of template.bugVariants) {
        expect(Number.isInteger(variant.lineIndex)).toBe(true);
        expect(variant.lineIndex).toBeGreaterThanOrEqual(0);
        expect(variant.lineIndex).toBeLessThan(template.cleanLines.length);
        expect(variant.tell.length).toBeGreaterThan(0);
        textsToScan.push(variant.buggyText);
        if (variant.filePathOverride !== undefined) {
          textsToScan.push(variant.filePathOverride);
        }
      }

      for (const text of textsToScan) {
        for (const slot of extractPlaceholders(text)) {
          expect(Object.hasOwn(VALID_SLOT_KEYS, slot)).toBe(true);
        }
      }
    }
  });

  it("validates Squawk dialogue ids, declared {{var}} placeholders, and grawlix gating", () => {
    const lines: readonly SquawkLineDef[] = ACT1_SQUAWK_LINES;
    const lineIds = new Set(lines.map((line) => line.id));
    expect(lineIds.size).toBe(lines.length);

    for (const line of lines) {
      const declared = new Set(line.vars ?? []);
      const usedInMasked = extractPlaceholders(line.maskedText);
      const usedInUncensored =
        line.uncensoredText !== undefined ? extractPlaceholders(line.uncensoredText) : [];
      const usedAll = new Set([...usedInMasked, ...usedInUncensored]);

      for (const varName of usedAll) {
        expect(declared.has(varName)).toBe(true);
      }
      for (const varName of declared) {
        expect(usedAll.has(varName)).toBe(true);
      }

      if (line.uncensoredText !== undefined) {
        expect(line.maskedText).toContain("*");
        expect(line.uncensoredText).not.toBe(line.maskedText);
      }
    }
  });

  it("keeps core tuning, event intervals, and MTTR tier cutoffs internally consistent", () => {
    expect(CORE_TUNING.tokens.initialCap).toBeGreaterThan(0);
    expect(CORE_TUNING.commit.hunksPerCommit).toBe(5);
    expect(CORE_TUNING.pipeline.baseCiCoverage).toBeLessThan(CORE_TUNING.pipeline.maxCiCoverage);
    expect(EVENTS_TUNING.goldenPrompt.minIntervalSec).toBeLessThan(
      EVENTS_TUNING.goldenPrompt.maxIntervalSec,
    );

    const tiers: readonly MttrTierDef[] = EVENTS_TUNING.incident.mttrTiers;
    expect(tiers.map((tier) => tier.tier)).toEqual(["S", "A", "B", "C"]);
    let previousCutoff = 0;
    for (const tier of tiers.slice(0, -1)) {
      expect(tier.maxMttrSec).toBeDefined();
      expect(tier.maxMttrSec ?? 0).toBeGreaterThan(previousCutoff);
      previousCutoff = tier.maxMttrSec ?? 0;
    }
    expect(tiers[tiers.length - 1]?.maxMttrSec).toBeUndefined();
    expect(EVENTS_TUNING.incident.decoyLogLines.length).toBeGreaterThanOrEqual(8);
  });
});
