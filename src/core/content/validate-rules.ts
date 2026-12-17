import type {
  AchievementDef,
  BossEventDef,
  EndingDef,
  JobHopPerkDef,
  QuillMonologueDef,
} from "./act23/schemas-act23";
import type { V1SquawkLineDef, V1UpgradeDef } from "./catalog";
import type {
  BugTypeDef,
  CharacterDef,
  HunkTemplateDef,
  MilestoneCopyDef,
  MilestoneDef,
  ModelDef,
  SquawkTrigger,
  TicketDef,
  TicketDomainSlots,
  UpgradeCopyDef,
} from "./schemas";
import type { CoreTuningDef, EventsTuningDef } from "./tuning-schemas";

const PLACEHOLDER_REGEX = /\{\{([a-zA-Z0-9_]+)\}\}/g;
const MIN_HUNK_LINES = 3;
const MAX_HUNK_LINES = 10;
const MAX_UPGRADE_NAME_WORDS = 2;
const MAX_UPGRADE_EFFECT_WORDS = 6;
export const MIN_ACT1_TICKETS = 15;
export const MIN_ACT1_TEMPLATES = 30;
export const REQUIRED_ACT1_TRIGGERS: readonly SquawkTrigger["kind"][] = [
  "game_start",
  "first_ship",
  "first_bug_caught",
  "first_pr_bounced",
  "model_drop",
  "incident_start",
  "incident_resolved",
  "milestone",
  "deploy_clean",
  "deploy_buggy",
  "rate_limited",
  "flow_activated",
  "golden_prompt_dm",
  "perf_review_act1",
];

const VALID_SLOT_KEYS: Readonly<Record<keyof TicketDomainSlots, true>> = {
  entity: true,
  entityType: true,
  entityPlural: true,
  field: true,
  route: true,
  component: true,
  fnName: true,
};

/** Injectable content bundle validated by validateContentCatalog(). */
export interface ContentCatalog {
  readonly models: readonly ModelDef[];
  readonly bugs: readonly BugTypeDef[];
  readonly upgrades: readonly V1UpgradeDef[];
  readonly upgradeCopy: Readonly<Record<string, UpgradeCopyDef | undefined>>;
  readonly milestones: readonly MilestoneDef[];
  readonly milestoneCopy: Readonly<Record<string, MilestoneCopyDef | undefined>>;
  readonly tickets: readonly TicketDef[];
  readonly hunkTemplates: readonly HunkTemplateDef[];
  readonly squawkLines: readonly V1SquawkLineDef[];
  readonly characters: Readonly<Record<string, CharacterDef | undefined>>;
  readonly coreTuning: CoreTuningDef;
  readonly eventsTuning: EventsTuningDef;
  readonly bosses?: readonly BossEventDef[];
  readonly achievements?: readonly AchievementDef[];
  readonly jobHopPerks?: readonly JobHopPerkDef[];
  readonly endings?: readonly EndingDef[];
  readonly monologues?: readonly QuillMonologueDef[];
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function extractPlaceholders(text: string): readonly string[] {
  return Array.from(text.matchAll(PLACEHOLDER_REGEX), (match) => match[1] ?? "");
}

function inUnitInterval(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

/** Verifies unique IDs within a content table. */
export function checkUniqueIds(
  label: string,
  items: readonly { readonly id: string }[],
  errors: string[],
): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) errors.push(`Duplicate ${label} id: "${item.id}"`);
    seen.add(item.id);
  }
}

function hasPrerequisiteCycle(startId: string, byId: ReadonlyMap<string, V1UpgradeDef>): boolean {
  const visited = new Set<string>();
  let current: string | undefined = startId;
  while (current !== undefined) {
    if (visited.has(current)) return true;
    visited.add(current);
    current = byId.get(current)?.prerequisiteId;
  }
  return false;
}

function validateUpgradeCopy(
  upgradeId: string,
  copy: UpgradeCopyDef | undefined,
  errors: string[],
): void {
  if (copy === undefined) {
    errors.push(`Missing UpgradeCopyDef for "${upgradeId}"`);
    return;
  }
  if (wordCount(copy.name) > MAX_UPGRADE_NAME_WORDS) {
    errors.push(`Upgrade "${upgradeId}" name exceeds ${String(MAX_UPGRADE_NAME_WORDS)} words`);
  }
  if (wordCount(copy.effectText) > MAX_UPGRADE_EFFECT_WORDS) {
    errors.push(
      `Upgrade "${upgradeId}" effectText exceeds ${String(MAX_UPGRADE_EFFECT_WORDS)} words`,
    );
  }
  if (copy.flavorLine.trim().length === 0) {
    errors.push(`Upgrade "${upgradeId}" has empty flavorLine`);
  }
}

/** Validates model and upgrade definitions, references, prerequisite DAG, and copy bounds. */
export function validateModelsAndUpgrades(catalog: ContentCatalog, errors: string[]): void {
  const modelMap = new Map(catalog.models.map((m) => [m.id, m]));
  checkUniqueIds("model", catalog.models, errors);
  for (const model of catalog.models) {
    if (!inUnitInterval(model.bugChance)) errors.push(`Model "${model.id}" bugChance out of [0,1]`);
    if (model.unlockCostDollars < 0) errors.push(`Model "${model.id}" has negative unlock cost`);
  }

  checkUniqueIds("upgrade", catalog.upgrades, errors);
  const upgradeMap = new Map(catalog.upgrades.map((u) => [u.id, u]));
  for (const upg of catalog.upgrades) {
    if (upg.baseCost <= 0) errors.push(`Upgrade "${upg.id}" baseCost must be > 0`);
    if (upg.costGrowth < 1) errors.push(`Upgrade "${upg.id}" costGrowth must be >= 1`);
    if (upg.maxLevel < 1) errors.push(`Upgrade "${upg.id}" maxLevel must be >= 1`);
    if (upg.prerequisiteId !== undefined && !upgradeMap.has(upg.prerequisiteId)) {
      errors.push(`Upgrade "${upg.id}" prerequisite "${upg.prerequisiteId}" not found`);
    } else if (hasPrerequisiteCycle(upg.id, upgradeMap)) {
      errors.push(`Upgrade "${upg.id}" has a prerequisite cycle`);
    }
    if (upg.unlocksModelId !== undefined) {
      const model = modelMap.get(upg.unlocksModelId);
      if (model === undefined) {
        errors.push(`Upgrade "${upg.id}" unknown model "${upg.unlocksModelId}"`);
      } else if (upg.baseCost !== model.unlockCostDollars) {
        errors.push(`Upgrade "${upg.id}" baseCost does not match model unlockCostDollars`);
      }
    }
    validateUpgradeCopy(upg.id, catalog.upgradeCopy[upg.id], errors);
  }
}

/** Validates bug defense matrix, triage log isolation, MTTR tier order, and tuning bounds. */
export function validateBugsAndTuning(catalog: ContentCatalog, errors: string[]): void {
  const upgradeMap = new Map(catalog.upgrades.map((u) => [u.id, u]));
  const errorCodes = new Set<string>();
  for (const bug of catalog.bugs) {
    if (errorCodes.has(bug.errorCode)) errors.push(`Duplicate bug errorCode: "${bug.errorCode}"`);
    errorCodes.add(bug.errorCode);
    if (!inUnitInterval(bug.dropsCoverageOnEscape)) {
      errors.push(`Bug "${bug.bugType}" dropsCoverageOnEscape out of [0,1]`);
    }
    if (bug.ciCatch.mode === "sometimes" && !inUnitInterval(bug.ciCatch.chance)) {
      errors.push(`Bug "${bug.bugType}" ciCatch.chance out of [0,1]`);
    }
    if (bug.incidentLogLines.length < catalog.eventsTuning.incident.triageRequiredMatches) {
      errors.push(`Bug "${bug.bugType}" has too few incidentLogLines`);
    }
    for (const line of bug.incidentLogLines) {
      if (!line.includes(bug.errorCode)) {
        errors.push(`Bug "${bug.bugType}" log line missing errorCode "${bug.errorCode}"`);
      }
    }
    for (const practiceId of bug.practiceCatchers) {
      if (upgradeMap.get(practiceId)?.category !== "practices") {
        errors.push(`Bug "${bug.bugType}" practiceCatcher "${practiceId}" is not a practice`);
      }
    }
  }
  for (const decoy of catalog.eventsTuning.incident.decoyLogLines) {
    for (const code of errorCodes) {
      if (decoy.includes(code)) errors.push(`Decoy log line contains bug errorCode "${code}"`);
    }
  }
  validateMttrAndIntervals(catalog, errors);
}

function validateMttrAndIntervals(catalog: ContentCatalog, errors: string[]): void {
  const tiers = catalog.eventsTuning.incident.mttrTiers;
  if (tiers.map((t) => t.tier).join(",") !== "S,A,B,C") errors.push("MTTR tiers must be S,A,B,C");
  let prev = 0;
  for (const tier of tiers.slice(0, -1)) {
    if (tier.maxMttrSec === undefined || tier.maxMttrSec <= prev) {
      errors.push(`MTTR tier "${tier.tier}" maxMttrSec must strictly increase`);
    } else prev = tier.maxMttrSec;
  }
  if (tiers[tiers.length - 1]?.maxMttrSec !== undefined) errors.push("Tier C must omit maxMttrSec");
  const gp = catalog.eventsTuning.goldenPrompt;
  if (gp.minIntervalSec >= gp.maxIntervalSec)
    errors.push("goldenPrompt minIntervalSec < maxIntervalSec");
  const pipe = catalog.coreTuning.pipeline;
  if (pipe.baseCiCoverage >= pipe.maxCiCoverage)
    errors.push("pipeline baseCiCoverage < maxCiCoverage");
  const review = catalog.coreTuning.review;
  if (!Number.isFinite(review.baseSkimDurationSec) || review.baseSkimDurationSec <= 0) {
    errors.push("review baseSkimDurationSec must be > 0");
  }
  if (!Number.isFinite(review.minSkimDurationSec) || review.minSkimDurationSec <= 0) {
    errors.push("review minSkimDurationSec must be > 0");
  }
  if (review.minSkimDurationSec > review.baseSkimDurationSec) {
    errors.push("review minSkimDurationSec must be <= baseSkimDurationSec");
  }
  if (!Number.isFinite(review.aiReviewTokenCost) || review.aiReviewTokenCost < 0) {
    errors.push("review aiReviewTokenCost must be >= 0");
  }
}

/** Validates hunk template line counts, bug variant indices, tells, and slot keys. */
export function validateHunkTemplate(tpl: HunkTemplateDef, errors: string[]): void {
  if (tpl.cleanLines.length < MIN_HUNK_LINES || tpl.cleanLines.length > MAX_HUNK_LINES) {
    errors.push(`Template "${tpl.id}" must have 3-10 cleanLines`);
  }
  if (tpl.bugVariants.length === 0) errors.push(`Template "${tpl.id}" needs >= 1 bugVariant`);
  const texts: string[] = [tpl.filePathTemplate, ...tpl.cleanLines.map((l) => l.text)];
  for (const variant of tpl.bugVariants) {
    if (
      !Number.isInteger(variant.lineIndex) ||
      variant.lineIndex < 0 ||
      variant.lineIndex >= tpl.cleanLines.length
    ) {
      errors.push(`Template "${tpl.id}" variant lineIndex out of range`);
    }
    if (variant.tell.trim().length === 0)
      errors.push(`Template "${tpl.id}" variant has empty tell`);
    texts.push(variant.buggyText);
    if (variant.filePathOverride !== undefined) texts.push(variant.filePathOverride);
  }
  for (const text of texts) {
    for (const slot of extractPlaceholders(text)) {
      if (!Object.hasOwn(VALID_SLOT_KEYS, slot)) {
        errors.push(`Template "${tpl.id}" uses unknown slot "{{${slot}}}"`);
      }
    }
  }
}

/** Validates Squawk dialogue placeholders, grawlix masking, and character metadata. */
export function validateDialogueAndCharacters(catalog: ContentCatalog, errors: string[]): void {
  checkUniqueIds("squawkLine", catalog.squawkLines, errors);
  for (const line of catalog.squawkLines) {
    const declared = new Set(line.vars ?? []);
    const used = new Set([
      ...extractPlaceholders(line.maskedText),
      ...(line.uncensoredText !== undefined ? extractPlaceholders(line.uncensoredText) : []),
    ]);
    for (const v of used) {
      if (!declared.has(v)) errors.push(`Dialogue "${line.id}" uses undeclared var "{{${v}}}"`);
    }
    for (const v of declared) {
      if (!used.has(v)) errors.push(`Dialogue "${line.id}" declares unused var "${v}"`);
    }
    if (
      line.uncensoredText !== undefined &&
      (!line.maskedText.includes("*") || line.uncensoredText === line.maskedText)
    ) {
      errors.push(`Dialogue "${line.id}" violates grawlix masking rule`);
    }
  }
  for (const [id, char] of Object.entries(catalog.characters)) {
    if (
      char === undefined ||
      char.displayName.trim().length === 0 ||
      char.role.trim().length === 0
    ) {
      errors.push(`Character "${id}" has missing displayName or role`);
    }
  }
}
