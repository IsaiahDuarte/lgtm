import { V1_ACHIEVEMENTS } from "./act23/achievements";
import { ACT_BOSSES, ENDLESS_BOSSES, GAME_ENDINGS, JOB_HOP_PERKS } from "./act23/bosses-endings";
import { QUILL_REASONING_MONOLOGUES } from "./act23/copy-act23";
import { AUDIT_CLEAN_LINES, AUDIT_SECRET_LINES } from "./audit-secrets";
import { BRAND, TIER_NAMES } from "./brand";
import { BUG_TYPE_LIST } from "./bugs";
import {
  ALL_HUNK_TEMPLATES,
  ALL_MODELS,
  ALL_SQUAWK_LINES,
  ALL_TICKETS,
  ALL_UPGRADE_COPY,
} from "./catalog";
import { CHARACTERS } from "./characters";
import { ACT1_MILESTONE_COPY } from "./copy";
import { MERGE_CONFLICT_TEMPLATES } from "./merge-conflicts";
import { PRODUCT_FEATURE_LABELS } from "./product-features";
import { MODEL_BENCHMARKS } from "./v6/benchmarks";
import { PROMPT_STANCES } from "./v6/prompt-stances";
import { V6_STICKERS } from "./v6/stickers";
import { FRONT_PAGE_ROASTS, SURGE_COPY } from "./v6/surges";
import {
  OFFLINE_AGENT_COPY,
  ONE_SHOT_CAPTIONS,
  REWRITE_LEGACY_FILES,
  REWRITE_RUST_MODULES,
  VIBE_OUTCOME_CAPTIONS,
  WANDER_BROKE_FEATURES,
  WANDER_FEATURES,
} from "./v6/v6-copy";
import {
  AGENT_ROLE_LIST,
  ENDLESS_OKRS,
  ORG_SEAT_BLUEPRINTS,
  PLAYBOOK_LIST,
  POSTMORTEM_DRAFT_PERKS,
  PRIYA_CAUGHT_YOUR_BUG_COPY,
  PRIYA_TRUST_MILESTONES,
  TEACH_RULE_LIST,
  TICKET_RISK_CLASS_LIST,
  TIER_ROLE_PROFILE_LIST,
} from "./v9";

/** Legacy vendor/family names forbidden in player-facing copy after V7 brand sweep (V7 §4). */
export const LEGACY_BRAND_PATTERN = /(quill|openquill|parallax)/gi;

/** Real AI model and vendor product names forbidden in all player-facing copy (V7 §4). */
export const REAL_AI_NAME_PATTERN =
  /(?<![a-z0-9])(claude|haiku|sonnet|opus|fable|flash|nano|nova|titan|chatgpt|gpt-?\d*|openai|anthropic|gemini|codex|copilot|llama|mistral|grok|deepseek|perplexity|devin)(?![a-z0-9])/gi;

/** Checks one player-facing string against both legacy brand and real-AI-name blocklists. */
export function checkBrandText(label: string, text: string, errors: string[]): void {
  const legacyMatches = [...text.matchAll(LEGACY_BRAND_PATTERN)].map((m) => m[0]);
  if (legacyMatches.length > 0) {
    errors.push(
      `[brand] ${label}: legacy brand token (${legacyMatches.join(", ")}) in "${text.slice(0, 90)}"`,
    );
  }
  const realAiMatches = [...text.matchAll(REAL_AI_NAME_PATTERN)].map((m) => m[0]);
  if (realAiMatches.length > 0) {
    errors.push(
      `[real-ai] ${label}: real AI name (${realAiMatches.join(", ")}) in "${text.slice(0, 90)}"`,
    );
  }
}

function checkList(prefix: string, items: readonly string[], errors: string[]): void {
  items.forEach((text, idx) => {
    checkBrandText(`${prefix}[${String(idx)}]`, text, errors);
  });
}

function checkCatalogBasics(errors: string[]): void {
  checkBrandText("BRAND", BRAND, errors);
  for (const [role, name] of Object.entries(TIER_NAMES)) {
    checkBrandText(`TIER_NAMES.${role}`, name, errors);
  }
  for (const model of ALL_MODELS) {
    checkBrandText(`model:${model.id}.quirkTag`, model.quirkTag, errors);
  }
  for (const [id, char] of Object.entries(CHARACTERS)) {
    checkBrandText(`character:${id}.displayName`, char.displayName, errors);
    checkBrandText(`character:${id}.role`, char.role, errors);
  }
  for (const [id, copy] of Object.entries(ALL_UPGRADE_COPY)) {
    if (copy === undefined) continue;
    checkBrandText(`upgrade:${id}.name`, copy.name, errors);
    checkBrandText(`upgrade:${id}.effectText`, copy.effectText, errors);
    checkBrandText(`upgrade:${id}.flavorLine`, copy.flavorLine, errors);
  }
  for (const [id, copy] of Object.entries(ACT1_MILESTONE_COPY)) {
    checkBrandText(`milestone:${id}.title`, copy.title, errors);
    checkBrandText(`milestone:${id}.toastText`, copy.toastText, errors);
  }
  for (const [key, label] of Object.entries(PRODUCT_FEATURE_LABELS)) {
    checkBrandText(`feature:${key}`, label, errors);
  }
}

function checkTicketsAndHunks(errors: string[]): void {
  for (const ticket of ALL_TICKETS) {
    checkBrandText(`ticket:${ticket.id}.title`, ticket.title, errors);
    checkBrandText(`ticket:${ticket.id}.commitSubject`, ticket.commitSubject, errors);
  }
  for (const tpl of ALL_HUNK_TEMPLATES) {
    checkBrandText(`hunk:${tpl.id}.filePath`, tpl.filePathTemplate, errors);
    tpl.cleanLines.forEach((line, idx) => {
      checkBrandText(`hunk:${tpl.id}.clean[${String(idx)}]`, line.text, errors);
    });
    tpl.bugVariants.forEach((variant, idx) => {
      const p = `hunk:${tpl.id}.bug[${String(idx)}]`;
      checkBrandText(`${p}.buggyText`, variant.buggyText, errors);
      checkBrandText(`${p}.tell`, variant.tell, errors);
      if (variant.filePathOverride !== undefined) {
        checkBrandText(`${p}.filePathOverride`, variant.filePathOverride, errors);
      }
    });
  }
}

function checkDialogueAndMeta(errors: string[]): void {
  for (const line of ALL_SQUAWK_LINES) {
    checkBrandText(`squawk:${line.id}.masked`, line.maskedText, errors);
    if (line.uncensoredText !== undefined) {
      checkBrandText(`squawk:${line.id}.uncensored`, line.uncensoredText, errors);
    }
    if (line.decision !== undefined) {
      checkBrandText(`squawk:${line.id}.accept`, line.decision.acceptLabel, errors);
      checkBrandText(`squawk:${line.id}.decline`, line.decision.declineLabel, errors);
    }
  }
  for (const bug of BUG_TYPE_LIST) {
    checkBrandText(`bug:${bug.bugType}.summary`, bug.incidentSummary, errors);
    checkList(`bug:${bug.bugType}.logs`, bug.incidentLogLines, errors);
  }
  for (const mc of MERGE_CONFLICT_TEMPLATES) {
    checkBrandText(`conflict:${mc.id}.filePath`, mc.filePath, errors);
    checkBrandText(`conflict:${mc.id}.hint`, mc.hint, errors);
    checkBrandText(`conflict:${mc.id}.clean`, mc.cleanSnippet, errors);
    checkBrandText(`conflict:${mc.id}.buggy`, mc.buggySnippet, errors);
  }
  AUDIT_SECRET_LINES.forEach((item, idx) => {
    checkBrandText(`auditSecret[${String(idx)}].code`, item.code, errors);
    checkBrandText(`auditSecret[${String(idx)}].label`, item.secretLabel, errors);
  });
  checkList("auditClean", AUDIT_CLEAN_LINES, errors);
}

function checkBossesEndingsAchievements(errors: string[]): void {
  for (const boss of [...ACT_BOSSES, ...ENDLESS_BOSSES]) {
    checkBrandText(`boss:${boss.id}.name`, boss.name, errors);
    checkBrandText(`boss:${boss.id}.subtitle`, boss.subtitle, errors);
  }
  for (const perk of JOB_HOP_PERKS) {
    checkBrandText(`perk:${perk.id}.name`, perk.name, errors);
    checkBrandText(`perk:${perk.id}.summary`, perk.summary, errors);
    checkBrandText(`perk:${perk.id}.flavor`, perk.flavorLine, errors);
  }
  for (const ending of GAME_ENDINGS) {
    checkBrandText(`ending:${ending.id}.title`, ending.title, errors);
    checkBrandText(`ending:${ending.id}.tagline`, ending.tagline, errors);
    checkBrandText(`ending:${ending.id}.summary`, ending.summary, errors);
  }
  for (const ach of V1_ACHIEVEMENTS) {
    checkBrandText(`achievement:${ach.id}.title`, ach.title, errors);
    checkBrandText(`achievement:${ach.id}.description`, ach.description, errors);
  }
  for (const mono of QUILL_REASONING_MONOLOGUES) {
    checkBrandText(`monologue:${mono.id}`, mono.text, errors);
  }
}

function checkV6BenchmarksAndStickers(errors: string[]): void {
  for (const bench of MODEL_BENCHMARKS) {
    checkBrandText(`benchmark:${bench.modelId}.title`, bench.title, errors);
    checkBrandText(`benchmark:${bench.modelId}.name`, bench.benchmarkName, errors);
    checkBrandText(`benchmark:${bench.modelId}.footnote`, bench.footnote, errors);
    checkBrandText(`benchmark:${bench.modelId}.summary`, bench.summaryText, errors);
    bench.bars.forEach((bar, idx) => {
      checkBrandText(`benchmark:${bench.modelId}.bar[${String(idx)}]`, bar.label, errors);
    });
  }
  for (const sticker of V6_STICKERS) {
    checkBrandText(`sticker:${sticker.id}.name`, sticker.name, errors);
    checkBrandText(`sticker:${sticker.id}.passive`, sticker.passiveText, errors);
    checkBrandText(`sticker:${sticker.id}.hint`, sticker.hint, errors);
    checkBrandText(`sticker:${sticker.id}.flavor`, sticker.flavor, errors);
  }
  for (const stance of PROMPT_STANCES) {
    checkBrandText(`stance:${stance.stance}.label`, stance.label, errors);
    checkBrandText(`stance:${stance.stance}.effect`, stance.effect, errors);
    checkList(`stance:${stance.stance}.echo`, stance.echoLines, errors);
  }
}

function checkV6SurgesAndCopy(errors: string[]): void {
  FRONT_PAGE_ROASTS.forEach((r, idx) => {
    checkBrandText(`roast[${String(idx)}]`, r.text, errors);
  });
  checkBrandText("surge.frontPage.title", SURGE_COPY.frontPage.title, errors);
  checkBrandText("surge.frontPage.sub", SURGE_COPY.frontPage.sub, errors);
  checkBrandText("surge.productHunt.title", SURGE_COPY.productHunt.title, errors);
  checkList("surge.productHunt.humblebrags", SURGE_COPY.productHunt.humblebrags, errors);
  checkBrandText("surge.influencerBug.title", SURGE_COPY.influencerBug.title, errors);
  checkBrandText("surge.influencerBug.sub", SURGE_COPY.influencerBug.sub, errors);
  checkList("vibe.win", VIBE_OUTCOME_CAPTIONS.win, errors);
  checkList("vibe.warn", VIBE_OUTCOME_CAPTIONS.warn, errors);
  checkList("vibe.fire", VIBE_OUTCOME_CAPTIONS.fire, errors);
  checkList("oneShot", ONE_SHOT_CAPTIONS, errors);
  checkList("rewrite.legacy", REWRITE_LEGACY_FILES, errors);
  checkList("rewrite.rust", REWRITE_RUST_MODULES, errors);
  checkList("wander.features", WANDER_FEATURES, errors);
  checkList("wander.broke", WANDER_BROKE_FEATURES, errors);
  checkBrandText("offline.defaultAgentName", OFFLINE_AGENT_COPY.defaultAgentName, errors);
}

function checkV9RolesAndPlaybooks(errors: string[]): void {
  for (const role of AGENT_ROLE_LIST) {
    checkBrandText(`v9.role:${role.id}`, `${role.name} ${role.summary}`, errors);
  }
  for (const profile of TIER_ROLE_PROFILE_LIST) {
    checkBrandText(`v9.tier:${profile.tier}.name`, profile.displayName, errors);
    checkList(`v9.tier:${profile.tier}.syco`, profile.reviewerSycophantLines, errors);
    checkList(`v9.tier:${profile.tier}.flag`, profile.reviewerFlagLines, errors);
  }
  for (const seat of ORG_SEAT_BLUEPRINTS) {
    checkBrandText(`v9.seat:${String(seat.seatIndex)}`, seat.label, errors);
  }
  for (const pb of PLAYBOOK_LIST) {
    checkBrandText(`v9.playbook:${pb.id}`, `${pb.name} ${pb.description}`, errors);
  }
  for (const rc of TICKET_RISK_CLASS_LIST) {
    checkBrandText(`v9.risk:${rc.id}`, `${rc.label} ${rc.description}`, errors);
  }
}

function checkV9TeachAndEndless(errors: string[]): void {
  for (const rule of TEACH_RULE_LIST) {
    checkBrandText(`v9.teach:${rule.id}.offer`, rule.priyaOfferText, errors);
    checkBrandText(`v9.teach:${rule.id}.acc`, rule.priyaAcceptedText, errors);
    checkBrandText(`v9.teach:${rule.id}.toast`, rule.autoFixToastText, errors);
  }
  checkBrandText("v9.priya.headline", PRIYA_CAUGHT_YOUR_BUG_COPY.headline, errors);
  for (const [bt, line] of Object.entries(PRIYA_CAUGHT_YOUR_BUG_COPY.linesByBugType)) {
    checkBrandText(`v9.priya.catch:${bt}`, line, errors);
  }
  for (const ms of PRIYA_TRUST_MILESTONES) {
    checkBrandText(`v9.priya.ms:${ms.id}`, `${ms.title} ${ms.priyaMessage}`, errors);
  }
  for (const okr of ENDLESS_OKRS) {
    checkBrandText(`v9.okr:${okr.id}`, `${okr.title} ${okr.danaPitch} ${okr.goalSummary}`, errors);
  }
  for (const perk of POSTMORTEM_DRAFT_PERKS) {
    checkBrandText(`v9.pm:${perk.id}`, `${perk.title} ${perk.summary} ${perk.flavorLine}`, errors);
  }
}

/**
 * Scans all player-facing strings across `src/core/content/**` for legacy Quill/Parallax names
 * and real AI vendor/model names (V7 §4). Storage IDs and icon IDs are intentionally excluded.
 */
export function validateCoreBrandCopy(): readonly string[] {
  const errors: string[] = [];
  checkCatalogBasics(errors);
  checkTicketsAndHunks(errors);
  checkDialogueAndMeta(errors);
  checkBossesEndingsAchievements(errors);
  checkV6BenchmarksAndStickers(errors);
  checkV6SurgesAndCopy(errors);
  checkV9RolesAndPlaybooks(errors);
  checkV9TeachAndEndless(errors);
  return errors;
}
