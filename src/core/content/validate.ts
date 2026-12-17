import { BUG_TYPE_LIST, BUG_TYPES } from "./bugs";
import {
  ALL_HUNK_TEMPLATES,
  ALL_MODELS,
  ALL_SQUAWK_LINES,
  ALL_TICKETS,
  ALL_UPGRADES,
  ALL_UPGRADE_COPY,
} from "./catalog";
import { CHARACTERS } from "./characters";
import { ACT1_MILESTONE_COPY, ACT1_UPGRADE_COPY } from "./copy";
import { ACT1_SQUAWK_LINES } from "./dialogue";
import { CORE_TUNING, EVENTS_TUNING } from "./events";
import { ACT1_HUNK_TEMPLATES } from "./hunks";
import { ACT1_MILESTONES } from "./milestones";
import { ACT1_MODELS } from "./models";
import { ACT1_TICKETS } from "./tickets";
import { ACT1_UPGRADES } from "./upgrades";
import {
  checkUniqueIds,
  MIN_ACT1_TEMPLATES,
  MIN_ACT1_TICKETS,
  REQUIRED_ACT1_TRIGGERS,
  validateBugsAndTuning,
  validateDialogueAndCharacters,
  validateHunkTemplate,
  validateModelsAndUpgrades,
} from "./validate-rules";
import type { ContentCatalog } from "./validate-rules";
import { validateV1Completeness } from "./validate-v1";

export type { ContentCatalog } from "./validate-rules";

/** Validation strictness options. */
export interface ValidateContentOptions {
  readonly requireAct1Completeness?: boolean;
  readonly requireV1Completeness?: boolean;
}

function isAllowedMixedBeat(
  beatId: string,
  lines: readonly ContentCatalog["squawkLines"][number][],
): boolean {
  if (beatId !== "act3_the_pr_open") return false;
  return lines.every(
    (line) =>
      line.trigger.kind === "the_pr_opened" ||
      (line.trigger.kind === "boss_start" && line.trigger.bossId === "act3_the_pr"),
  );
}

function validateBeatGroups(catalog: ContentCatalog, errors: string[]): void {
  const byBeat = new Map<string, (typeof catalog.squawkLines)[number][]>();
  for (const line of catalog.squawkLines) {
    if (line.beatId === undefined) continue;
    const list = byBeat.get(line.beatId);
    if (list !== undefined) list.push(line);
    else byBeat.set(line.beatId, [line]);
  }
  for (const [beatId, lines] of byBeat) {
    const firstTrigger = JSON.stringify(lines[0]?.trigger);
    const hasMixed = lines.some((line) => JSON.stringify(line.trigger) !== firstTrigger);
    if (hasMixed && !isAllowedMixedBeat(beatId, lines)) {
      errors.push(`Beat "${beatId}" mixes mismatched triggers`);
    }
    if (lines.length === 1 && lines[0]?.order === undefined) continue;
    const orders = lines.map((line) => line.order).sort((a, b) => (a ?? -1) - (b ?? -1));
    if (!orders.every((ord, idx) => ord === idx + 1)) {
      errors.push(`Beat "${beatId}" must have unique contiguous order 1..${String(lines.length)}`);
    }
  }
}

function validateAct1Completeness(catalog: ContentCatalog, errors: string[]): void {
  const act1StoryCount = catalog.tickets.filter((t) => t.act === 1 && !t.isFiller).length;
  if (act1StoryCount < MIN_ACT1_TICKETS) {
    errors.push(
      `Act 1 requires >= ${String(MIN_ACT1_TICKETS)} story tickets (found ${String(act1StoryCount)})`,
    );
  }
  if (catalog.hunkTemplates.length < MIN_ACT1_TEMPLATES) {
    errors.push(
      `Act 1 requires >= ${String(MIN_ACT1_TEMPLATES)} hunk templates (found ${String(catalog.hunkTemplates.length)})`,
    );
  }
  const coveredBugs = new Set<string>();
  for (const tpl of catalog.hunkTemplates) {
    for (const variant of tpl.bugVariants) {
      if (variant.tell.trim().length > 0) coveredBugs.add(variant.bugType);
    }
  }
  for (const bugType of Object.keys(BUG_TYPES)) {
    if (!coveredBugs.has(bugType)) {
      errors.push(`Act 1 completeness: BugType "${bugType}" has no hunk template variant`);
    }
  }
  const coveredTriggers = new Set(catalog.squawkLines.map((line) => line.trigger.kind));
  for (const triggerKind of REQUIRED_ACT1_TRIGGERS) {
    if (!coveredTriggers.has(triggerKind)) {
      errors.push(`Act 1 completeness: missing Squawk dialogue for trigger "${triggerKind}"`);
    }
  }
}

function validateTicketsAndMilestones(catalog: ContentCatalog, errors: string[]): void {
  const modelIds = new Set(catalog.models.map((m) => m.id));
  checkUniqueIds("milestone", catalog.milestones, errors);
  for (const ms of catalog.milestones) {
    if (ms.rewardDollars <= 0) errors.push(`Milestone "${ms.id}" rewardDollars must be > 0`);
    if (ms.condition.kind === "model_unlocked" && !modelIds.has(ms.condition.modelId)) {
      errors.push(`Milestone "${ms.id}" references unknown model "${ms.condition.modelId}"`);
    }
    const copy = catalog.milestoneCopy[ms.id];
    if (
      copy === undefined ||
      copy.title.trim().length === 0 ||
      copy.toastText.trim().length === 0
    ) {
      errors.push(`Milestone "${ms.id}" has missing or empty copy`);
    }
  }

  checkUniqueIds("ticket", catalog.tickets, errors);
  for (const ticket of catalog.tickets) {
    if (ticket.hunksRequired < 1) errors.push(`Ticket "${ticket.id}" hunksRequired must be >= 1`);
    if (ticket.tags.length === 0) {
      errors.push(`Ticket "${ticket.id}" must have at least one tag`);
    } else if (
      catalog.hunkTemplates.length > 0 &&
      !catalog.hunkTemplates.some((tpl) => tpl.tags.some((tag) => ticket.tags.includes(tag)))
    ) {
      errors.push(`Ticket "${ticket.id}" tags match no hunk template`);
    }
  }

  checkUniqueIds("hunkTemplate", catalog.hunkTemplates, errors);
  for (const tpl of catalog.hunkTemplates) {
    validateHunkTemplate(tpl, errors);
  }
}

/** Validates an explicit ContentCatalog against engineering.md §5 rules; empty array = valid. */
export function validateContentCatalog(
  catalog: ContentCatalog,
  options: ValidateContentOptions = {},
): readonly string[] {
  const errors: string[] = [];
  validateModelsAndUpgrades(catalog, errors);
  validateBugsAndTuning(catalog, errors);
  validateTicketsAndMilestones(catalog, errors);
  validateDialogueAndCharacters(catalog, errors);
  validateBeatGroups(catalog, errors);
  if (options.requireAct1Completeness === true) {
    validateAct1Completeness(catalog, errors);
  }
  if (options.requireV1Completeness === true) {
    validateV1Completeness(catalog, errors);
  }
  return errors;
}

/** Validates the active Act 1 content tables; returns human-readable errors (empty = valid). */
export function validateContent(options: ValidateContentOptions = {}): readonly string[] {
  return validateContentCatalog(
    {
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
    },
    options,
  );
}

/** Validates the unified Full V1 content catalog across all 3 acts, bosses, perks, endings, and achievements. */
export function validateV1Content(
  options: ValidateContentOptions = { requireAct1Completeness: true, requireV1Completeness: true },
): readonly string[] {
  return validateContentCatalog(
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
    },
    options,
  );
}
