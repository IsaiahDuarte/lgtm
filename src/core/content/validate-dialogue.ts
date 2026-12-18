import type { V1SquawkLineDef, V1SquawkTrigger } from "./catalog";
import type { CoreTuningDef } from "./tuning-schemas";

const PLACEHOLDER_REGEX = /\{\{([a-zA-Z0-9_]+)\}\}/g;
const ANY_MUSTACHE_REGEX = /\{\{[^}]*\}\}/;
const DANGLING_ATTACHMENT_REGEX = /👇|👆|\bpaste this\b/i;

/** Exhaustive contract of template variables guaranteed to be supplied by each trigger call site. */
export const TRIGGER_SUPPLIED_VARS: Readonly<Record<V1SquawkTrigger["kind"], readonly string[]>> = {
  game_start: [],
  first_ship: [],
  first_bug_caught: ["bugType", "xp"],
  first_pr_bounced: ["bugType", "ticketTitle"],
  model_drop: [],
  incident_start: ["errorCode", "summary"],
  incident_resolved: ["mttrSec", "tier", "lessons"],
  milestone: ["milestoneTitle", "reward"],
  deploy_clean: ["ticketTitle", "version", "users"],
  deploy_buggy: ["ticketTitle", "version", "users"],
  rate_limited: [],
  flow_activated: [],
  golden_prompt_dm: [],
  perf_review_act1: ["ticketsShipped", "incidentsSurvived", "bugsCaught"],
  ambient_banter: ["ticketsShipped", "incidents"],
  dm_decision: [],
  challenge_completed: ["title", "rewardDollars", "rewardXp"],
  challenge_failed: ["title"],
  act_start: ["ticketsShipped"],
  ai_first_initiative: [],
  layoffs_event: [],
  oncall_3am: [],
  priya_quits: [],
  job_hop_offer: [],
  job_hop_accepted: [],
  theo_vibe_coding: [],
  yolo_enabled: [],
  rm_rf_event: [],
  friday_deploy: ["version"],
  model_outage: [],
  merge_conflict: [],
  boss_start: [],
  boss_victory: ["users"],
  the_pr_opened: [],
  ending_beat: [],
  v2_hook: [],
  offline_catchup: ["unread", "incidents", "usersLost", "arr"],
};

function extractPlaceholders(text: string): readonly string[] {
  return Array.from(text.matchAll(PLACEHOLDER_REGEX), (match) => match[1] ?? "");
}

function renderWithSuppliedVars(text: string, supplied: ReadonlySet<string>): string {
  return text.replace(PLACEHOLDER_REGEX, (raw, name: string) => (supplied.has(name) ? "VAL" : raw));
}

function checkTextPlaceholdersAndContent(
  lineId: string,
  text: string,
  supplied: ReadonlySet<string>,
  errors: string[],
): void {
  const rendered = renderWithSuppliedVars(text, supplied);
  if (ANY_MUSTACHE_REGEX.test(rendered)) {
    errors.push(`Dialogue "${lineId}" leaves unreplaced "{{...}}" placeholder after trigger vars`);
  }
  if (DANGLING_ATTACHMENT_REGEX.test(text)) {
    errors.push(`Dialogue "${lineId}" references missing attachment/pointer ("👇"/"paste this")`);
  }
}

/** Validates every Squawk line's declared vars, runtime trigger var supply, rendered placeholders, and grawlix. */
export function validateSquawkLineContent(
  lines: readonly V1SquawkLineDef[],
  errors: string[],
): void {
  for (const line of lines) {
    const declared = new Set(line.vars ?? []);
    const supplied = new Set(TRIGGER_SUPPLIED_VARS[line.trigger.kind]);
    const used = new Set([
      ...extractPlaceholders(line.maskedText),
      ...(line.uncensoredText !== undefined ? extractPlaceholders(line.uncensoredText) : []),
    ]);
    for (const v of used) {
      if (!declared.has(v)) errors.push(`Dialogue "${line.id}" uses undeclared var "{{${v}}}"`);
      if (!supplied.has(v)) {
        errors.push(
          `Dialogue "${line.id}" uses var "{{${v}}}" not supplied by trigger "${line.trigger.kind}"`,
        );
      }
    }
    for (const v of declared) {
      if (!used.has(v)) errors.push(`Dialogue "${line.id}" declares unused var "${v}"`);
    }
    checkTextPlaceholdersAndContent(line.id, line.maskedText, supplied, errors);
    if (line.uncensoredText !== undefined) {
      checkTextPlaceholdersAndContent(line.id, line.uncensoredText, supplied, errors);
      if (!line.maskedText.includes("*") || line.uncensoredText === line.maskedText) {
        errors.push(`Dialogue "${line.id}" violates grawlix masking rule`);
      }
    }
  }
}

/** Validates LGTM cash-gap multipliers and timed DM challenge tuning bounds. */
export function validateEconomyAndChallengeTuning(
  coreTuning: CoreTuningDef,
  errors: string[],
): void {
  const eco = coreTuning.economy;
  if (!Number.isFinite(eco.lgtmBountyMultiplier) || eco.lgtmBountyMultiplier < 1) {
    errors.push("economy lgtmBountyMultiplier must be >= 1");
  }
  if (!Number.isFinite(eco.lgtmStreakBonusPerStep) || eco.lgtmStreakBonusPerStep < 0) {
    errors.push("economy lgtmStreakBonusPerStep must be >= 0");
  }
  if (!Number.isFinite(eco.lgtmStreakBonusMax) || eco.lgtmStreakBonusMax < 0) {
    errors.push("economy lgtmStreakBonusMax must be >= 0");
  }
  if (!Number.isFinite(eco.hunkValueBonusPerExtraLine) || eco.hunkValueBonusPerExtraLine < 0) {
    errors.push("economy hunkValueBonusPerExtraLine must be >= 0");
  }
  if (
    !Number.isFinite(coreTuning.review.cleanReviewXpPerSkimLevel) ||
    coreTuning.review.cleanReviewXpPerSkimLevel < 0
  ) {
    errors.push("review cleanReviewXpPerSkimLevel must be >= 0");
  }
  const chal = coreTuning.challenges;
  if (
    chal.eodDemoDurationSec <= 0 ||
    chal.reviewSprintDurationSec <= 0 ||
    chal.skipTestsDurationSec <= 0 ||
    chal.cleanShipDurationSec <= 0 ||
    chal.promptSprintDurationSec <= 0
  ) {
    errors.push("challenge durations must be > 0");
  }
  if (chal.skipTestsCashMultiplier < 1) {
    errors.push("challenges skipTestsCashMultiplier must be >= 1");
  }
}
