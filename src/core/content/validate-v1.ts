import { V1_ACHIEVEMENTS } from "./act23/achievements";
import { ACT_BOSSES, GAME_ENDINGS, JOB_HOP_PERKS } from "./act23/bosses-endings";
import { QUILL_REASONING_MONOLOGUES } from "./act23/copy-act23";
import { MERGE_CONFLICT_TEMPLATES } from "./merge-conflicts";
import { checkUniqueIds } from "./validate-rules";
import type { ContentCatalog } from "./validate-rules";

const MIN_STORY_TICKETS_PER_ACT = 20;
const MIN_V1_TEMPLATES = 150;
const MIN_V1_ACHIEVEMENTS = 30;
const EXPECTED_V1_BOSSES = 6;
const EXPECTED_JOB_HOP_PERKS = 3;
const EXPECTED_GAME_ENDINGS = 2;

function validateBossesAndPerks(
  catalog: ContentCatalog,
  ticketIds: ReadonlySet<string>,
  modelIds: ReadonlySet<string>,
  upgradeIds: ReadonlySet<string>,
  squawkIds: ReadonlySet<string>,
  errors: string[],
): void {
  const bosses = catalog.bosses ?? ACT_BOSSES;
  checkUniqueIds("boss", bosses, errors);
  if (bosses.length !== EXPECTED_V1_BOSSES) {
    errors.push(`V1 requires ${String(EXPECTED_V1_BOSSES)} Act bosses`);
  }
  for (const boss of bosses) {
    if (!ticketIds.has(boss.triggerTicketId)) {
      errors.push(`Boss "${boss.id}" references unknown ticket "${boss.triggerTicketId}"`);
    }
    if (!squawkIds.has(boss.warningLineId)) {
      errors.push(`Boss "${boss.id}" references unknown warning line "${boss.warningLineId}"`);
    }
  }
  const perks = catalog.jobHopPerks ?? JOB_HOP_PERKS;
  checkUniqueIds("jobHopPerk", perks, errors);
  if (perks.length !== EXPECTED_JOB_HOP_PERKS) {
    errors.push(`V1 requires ${String(EXPECTED_JOB_HOP_PERKS)} job-hop perks`);
  }
  for (const perk of perks) {
    if (perk.effect.kind === "starting_upgrade" && !upgradeIds.has(perk.effect.upgradeId)) {
      errors.push(
        `Job-hop perk "${perk.id}" references unknown upgrade "${perk.effect.upgradeId}"`,
      );
    }
    if (perk.effect.kind === "starting_model" && !modelIds.has(perk.effect.modelId)) {
      errors.push(`Job-hop perk "${perk.id}" references unknown model "${perk.effect.modelId}"`);
    }
  }
}

function validateEndingsAndAchievements(
  catalog: ContentCatalog,
  squawkIds: ReadonlySet<string>,
  errors: string[],
): void {
  const achievements = catalog.achievements ?? V1_ACHIEVEMENTS;
  checkUniqueIds("achievement", achievements, errors);
  if (achievements.length < MIN_V1_ACHIEVEMENTS) {
    errors.push(`V1 requires >= ${String(MIN_V1_ACHIEVEMENTS)} achievements`);
  }
  const endings = catalog.endings ?? GAME_ENDINGS;
  checkUniqueIds("ending", endings, errors);
  if (endings.length !== EXPECTED_GAME_ENDINGS) {
    errors.push(`V1 requires ${String(EXPECTED_GAME_ENDINGS)} endings`);
  }
  for (const ending of endings) {
    for (const lineId of ending.epilogueLineIds) {
      if (!squawkIds.has(lineId)) {
        errors.push(`Ending "${ending.id}" references unknown epilogue line "${lineId}"`);
      }
    }
    if (!squawkIds.has(ending.v2HookLineId)) {
      errors.push(`Ending "${ending.id}" references unknown v2HookLineId "${ending.v2HookLineId}"`);
    }
  }
  checkUniqueIds("monologue", catalog.monologues ?? QUILL_REASONING_MONOLOGUES, errors);
}

const MIN_MERGE_CONFLICT_CONTEXT_LINES = 2;

function validateMergeConflictTemplates(catalog: ContentCatalog, errors: string[]): void {
  const conflicts = catalog.mergeConflicts ?? MERGE_CONFLICT_TEMPLATES;
  checkUniqueIds("mergeConflict", conflicts, errors);
  if (conflicts.length === 0) {
    errors.push("V1 requires >= 1 merge conflict template");
    return;
  }
  for (const tpl of conflicts) {
    if (tpl.filePath.trim().length === 0) {
      errors.push(`MergeConflict "${tpl.id}" has empty filePath`);
    }
    if (tpl.hint.trim().length === 0) {
      errors.push(`MergeConflict "${tpl.id}" must have a non-empty spec hint`);
    }
    if (tpl.contextBefore.length < MIN_MERGE_CONFLICT_CONTEXT_LINES) {
      errors.push(`MergeConflict "${tpl.id}" needs >= 2 contextBefore lines`);
    }
    if (tpl.contextAfter.length < MIN_MERGE_CONFLICT_CONTEXT_LINES) {
      errors.push(`MergeConflict "${tpl.id}" needs >= 2 contextAfter lines`);
    }
    if (
      tpl.cleanSnippet.trim().length === 0 ||
      tpl.buggySnippet.trim().length === 0 ||
      tpl.cleanSnippet === tpl.buggySnippet
    ) {
      errors.push(`MergeConflict "${tpl.id}" needs distinct non-empty clean and buggy snippets`);
    }
  }
}

/** Validates Full V1 completeness across Acts 1-3 tickets, templates, bosses, perks, endings, and achievements. */
export function validateV1Completeness(catalog: ContentCatalog, errors: string[]): void {
  for (const act of [1, 2, 3] as const) {
    const count = catalog.tickets.filter((t) => t.act === act && !t.isFiller).length;
    if (count < MIN_STORY_TICKETS_PER_ACT) {
      errors.push(
        `Act ${String(act)} requires >= ${String(MIN_STORY_TICKETS_PER_ACT)} story tickets (found ${String(count)})`,
      );
    }
  }
  if (catalog.hunkTemplates.length < MIN_V1_TEMPLATES) {
    errors.push(
      `V1 requires >= ${String(MIN_V1_TEMPLATES)} hunk templates (found ${String(catalog.hunkTemplates.length)})`,
    );
  }
  const ticketIds = new Set(catalog.tickets.map((t) => t.id));
  const modelIds = new Set(catalog.models.map((m) => m.id));
  const upgradeIds = new Set(catalog.upgrades.map((u) => u.id));
  const squawkIds = new Set(catalog.squawkLines.map((l) => l.id));
  validateBossesAndPerks(catalog, ticketIds, modelIds, upgradeIds, squawkIds, errors);
  validateEndingsAndAchievements(catalog, squawkIds, errors);
  validateMergeConflictTemplates(catalog, errors);
}
