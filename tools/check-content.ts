import { V1_ACHIEVEMENTS } from "../src/core/content/act23/achievements";
import { ACT_BOSSES } from "../src/core/content/act23/bosses-endings";
import { checkBrandText, validateCoreBrandCopy } from "../src/core/content/brand-guard";
import {
  ALL_HUNK_TEMPLATES,
  ALL_MODELS,
  ALL_SQUAWK_LINES,
  ALL_TICKETS,
  ALL_UPGRADES,
} from "../src/core/content/catalog";
import { validateV1Content } from "../src/core/content/validate";
import { ACT1_PROMPTS, ACT2_PROMPTS, ACT3_PROMPTS } from "../src/render/prompt-flavor-acts";
import {
  DEFAULT_MODEL_POOL,
  FIRST_TICKET_PROMPT,
  MODEL_DISPLAY_NAMES,
  MODEL_POOLS,
  promptLineText,
} from "../src/render/prompt-flavor-pools";
import type { ModelBeatPool, PromptLine } from "../src/render/prompt-flavor-pools";
import {
  FLOW_PROMPTS,
  GOLDEN_PROMPTS,
  POST_CATCH_PROMPTS,
  POST_CATCH_REPLIES,
  POST_RECOVERY_PROMPTS,
  YOLO_PROMPTS,
} from "../src/render/prompt-flavor-situational";
import { BADGE_META } from "../src/ui/badge-icons";
import { HELP_SECTIONS } from "../src/ui/help-content";

const ALL_PROMPT_LINE_POOLS: Readonly<Record<string, readonly PromptLine[]>> = {
  ACT1_PROMPTS,
  ACT2_PROMPTS,
  ACT3_PROMPTS,
  GOLDEN_PROMPTS,
  FLOW_PROMPTS,
  POST_RECOVERY_PROMPTS,
  POST_CATCH_PROMPTS,
  YOLO_PROMPTS,
  POST_CATCH_REPLIES,
};

function checkPromptLine(label: string, line: PromptLine, errors: string[]): void {
  checkBrandText(label, promptLineText(line, false), errors);
  checkBrandText(`${label}.uncensored`, promptLineText(line, true), errors);
}

function checkModelBeatPool(prefix: string, pool: ModelBeatPool, errors: string[]): void {
  pool.verbs.forEach((v, i) => {
    checkBrandText(`${prefix}.verbs[${String(i)}]`, v, errors);
  });
  pool.toolBeats.forEach((b, i) => {
    checkBrandText(`${prefix}.toolBeats[${String(i)}]`, b, errors);
  });
  pool.replies.forEach((r, i) => {
    checkPromptLine(`${prefix}.replies[${String(i)}]`, r, errors);
  });
}

function validateUiAndPoolBrandCopy(): readonly string[] {
  const errors: string[] = [];
  for (const [id, name] of Object.entries(MODEL_DISPLAY_NAMES)) {
    checkBrandText(`prompt-flavor-pools:displayName.${id}`, name, errors);
  }
  checkPromptLine("prompt-flavor-pools:FIRST_TICKET_PROMPT", FIRST_TICKET_PROMPT, errors);
  checkModelBeatPool("prompt-flavor-pools:DEFAULT_MODEL_POOL", DEFAULT_MODEL_POOL, errors);
  for (const [id, pool] of Object.entries(MODEL_POOLS)) {
    checkModelBeatPool(`prompt-flavor-pools:${id}`, pool, errors);
  }
  for (const [name, lines] of Object.entries(ALL_PROMPT_LINE_POOLS)) {
    lines.forEach((line, i) => {
      checkPromptLine(`prompt-flavor:${name}[${String(i)}]`, line, errors);
    });
  }
  for (const section of HELP_SECTIONS) {
    checkBrandText(`help:${section.heading}`, section.heading, errors);
    section.items.forEach((item, i) => {
      checkBrandText(`help:${section.heading}[${String(i)}]`, item.text, errors);
    });
  }
  for (const [id, meta] of Object.entries(BADGE_META)) {
    checkBrandText(`badge:${id}.tip`, meta.tip, errors);
  }
  return errors;
}

/**
 * CLI entrypoint validating the full unified V1 content catalog across Acts 1-3
 * against engineering.md §5 rules plus V7 §4 Teraflop brand & real-AI-name guards.
 */
export function runContentCheck(): void {
  const errors = [
    ...validateV1Content({
      requireAct1Completeness: true,
      requireV1Completeness: true,
    }),
    ...validateCoreBrandCopy(),
    ...validateUiAndPoolBrandCopy(),
  ];

  if (errors.length > 0) {
    console.error(`[check:content] FAILED with ${String(errors.length)} error(s):`);
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(
    `[check:content] PASS (Full V1 Acts 1-3: ${String(ALL_MODELS.length)} models, ${String(ALL_UPGRADES.length)} upgrades, ${String(ALL_TICKETS.length)} tickets, ${String(ALL_HUNK_TEMPLATES.length)} templates, ${String(ALL_SQUAWK_LINES.length)} Squawk lines, ${String(ACT_BOSSES.length)} bosses, ${String(V1_ACHIEVEMENTS.length)} achievements; V7 brand & real-AI-name guard clean).`,
  );
}

runContentCheck();
