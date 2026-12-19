import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { BUG_TYPES } from "../content/bugs";
import { getHunkTemplatesForAct } from "../content/catalog";
import { ACT1_HUNK_TEMPLATES } from "../content/hunks";
import type {
  HunkBugVariant,
  HunkTemplateDef,
  TicketDef,
  TicketDomainSlots,
} from "../content/schemas";
import type { BugType, CodeLine, EditorHunk, HunkBug } from "../domain-types";
import {
  activeModelDef,
  effectiveBeat,
  effectiveBugChance,
  effectiveLinesPerHunk,
  effectiveSwarmLaneCount,
} from "../formulas";
import { drawFrom } from "../rng";
import type { RngState } from "../rng";
import type { GameState } from "../state";
import { allocateEntityId } from "../step-result";
import { ratio, seconds } from "../units";
import { classifyHunkRisk } from "../v9/risk-tags";

const MIN_READABLE_DIFF_LINES = 4;
const SLOT_PATTERN = /\{\{(entity|entityType|entityPlural|field|route|component|fnName)\}\}/g;

const SLOT_KEYS: Readonly<Record<keyof TicketDomainSlots, true>> = {
  entity: true,
  entityType: true,
  entityPlural: true,
  field: true,
  route: true,
  component: true,
  fnName: true,
};

function isSlotKey(key: string): key is keyof TicketDomainSlots {
  return Object.hasOwn(SLOT_KEYS, key);
}

/** Interpolates all 7 `{{slot}}` placeholders using a ticket's domainSlots. */
export function interpolateSlots(template: string, slots: TicketDomainSlots): string {
  return template.replace(SLOT_PATTERN, (full, key: string) =>
    isSlotKey(key) ? slots[key] : full,
  );
}

function pickTemplate(
  rngState: RngState,
  ticket: TicketDef,
  allTemplates: readonly HunkTemplateDef[],
): { readonly template: HunkTemplateDef; readonly rngState: RngState } {
  const matching = allTemplates.filter((tpl) => tpl.tags.some((tag) => ticket.tags.includes(tag)));
  const pool = matching.length > 0 ? matching : allTemplates;
  if (pool.length === 1) {
    const only = pool[0];
    if (only !== undefined) return { template: only, rngState };
  }
  const draw = drawFrom(rngState, "editor", (rng) => rng.nextInt(0, pool.length - 1));
  const chosen = pool[draw.value] ?? ACT1_HUNK_TEMPLATES[0];
  return { template: chosen, rngState: draw.rngState };
}

function sliceWindow(
  rngState: RngState,
  lines: readonly CodeLine[],
  maxLines: number,
  bugLineIndex: number | null,
): {
  readonly lines: readonly CodeLine[];
  readonly adjustedBugIndex: number | null;
  readonly rngState: RngState;
} {
  if (lines.length <= maxLines) {
    return { lines, adjustedBugIndex: bugLineIndex, rngState };
  }
  const maxStart = lines.length - maxLines;
  if (bugLineIndex === null) {
    const draw = drawFrom(rngState, "editor", (rng) => rng.nextInt(0, maxStart));
    return {
      lines: lines.slice(draw.value, draw.value + maxLines),
      adjustedBugIndex: null,
      rngState: draw.rngState,
    };
  }
  const minValid = Math.max(0, bugLineIndex - maxLines + 1);
  const maxValid = Math.min(maxStart, bugLineIndex);
  const draw =
    minValid === maxValid
      ? { value: minValid, rngState }
      : drawFrom(rngState, "editor", (rng) => rng.nextInt(minValid, maxValid));
  return {
    lines: lines.slice(draw.value, draw.value + maxLines),
    adjustedBugIndex: bugLineIndex - draw.value,
    rngState: draw.rngState,
  };
}

function buildCodeLines(
  template: HunkTemplateDef,
  slots: TicketDomainSlots,
  variant: HunkBugVariant | null,
): readonly CodeLine[] {
  return template.cleanLines.map((line, idx): CodeLine => {
    const cleanText = interpolateSlots(line.text, slots);
    if (variant?.lineIndex === idx) {
      return {
        lineNumber: idx + 1,
        kind: variant.buggyKind ?? line.kind,
        text: interpolateSlots(variant.buggyText, slots),
        fixedText: cleanText,
        fixedKind: line.kind,
      };
    }
    return { lineNumber: idx + 1, kind: line.kind, text: cleanText };
  });
}

function quirkFavoredBug(
  state: GameState,
): { readonly bugType: BugType; readonly weight: number } | null {
  if (state.v6.stance === "yolo") {
    return { bugType: "deleted_tests", weight: ACT23_TUNING.quirks.deletesTestsBugWeight };
  }
  const quirk = activeModelDef(state).quirk;
  if (quirk === "wanders") {
    return { bugType: "agent_wandered", weight: ACT23_TUNING.quirks.wandersBugWeight };
  }
  return null;
}

function pickWeightedVariant(
  rngState: RngState,
  variants: readonly HunkBugVariant[],
  favored: { readonly bugType: BugType; readonly weight: number },
): { readonly variant: HunkBugVariant | null; readonly rngState: RngState } {
  const weights = variants.map((v) => (v.bugType === favored.bugType ? favored.weight : 1));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  const pick = drawFrom(rngState, "bugs", (rng) => rng.nextInt(0, totalWeight - 1));
  let cursor = pick.value;
  for (let i = 0; i < variants.length; i += 1) {
    const w = weights[i] ?? 1;
    if (cursor < w) {
      return { variant: variants[i] ?? null, rngState: pick.rngState };
    }
    cursor -= w;
  }
  return { variant: variants[0] ?? null, rngState: pick.rngState };
}

function rollBugVariant(
  state: GameState,
  rngState: RngState,
  template: HunkTemplateDef,
): { readonly variant: HunkBugVariant | null; readonly rngState: RngState } {
  const bugChance = effectiveBugChance(state);
  const roll = drawFrom(rngState, "bugs", (rng) => rng.nextChance(bugChance));
  if (!roll.value || template.bugVariants.length === 0) {
    return { variant: null, rngState: roll.rngState };
  }
  if (template.bugVariants.length === 1) {
    return { variant: template.bugVariants[0] ?? null, rngState: roll.rngState };
  }
  const favored = quirkFavoredBug(state);
  if (favored !== null && template.bugVariants.some((v) => v.bugType === favored.bugType)) {
    return pickWeightedVariant(roll.rngState, template.bugVariants, favored);
  }
  const pick = drawFrom(roll.rngState, "bugs", (rng) =>
    rng.nextInt(0, template.bugVariants.length - 1),
  );
  return { variant: template.bugVariants[pick.value] ?? null, rngState: pick.rngState };
}

function allocateHunkBug(
  state: GameState,
  variant: HunkBugVariant | null,
  adjustedBugIndex: number | null,
): { readonly bug: HunkBug | null; readonly state: GameState } {
  if (variant === null || adjustedBugIndex === null) {
    return { bug: null, state };
  }
  const bugAlloc = allocateEntityId(state, "bug");
  return {
    state: bugAlloc.state,
    bug: {
      id: bugAlloc.id,
      bugType: variant.bugType,
      severity: BUG_TYPES[variant.bugType].severity,
      lineIndex: adjustedBugIndex,
      tell: variant.tell,
    },
  };
}

function computeLaneStaggerSec(state: GameState, laneIndex: number) {
  const lanes = effectiveSwarmLaneCount(state);
  if (lanes <= 1 || laneIndex <= 0) return undefined;
  return seconds((laneIndex * effectiveBeat(state)) / lanes);
}

/** Renders a new deterministic EditorHunk for the active ticket with slot interpolation and slicing. */
export function renderEditorHunk(
  state: GameState,
  ticket: TicketDef,
  laneIndex: number,
  templates: readonly HunkTemplateDef[] = getHunkTemplatesForAct(state.clock.act),
): { readonly hunk: EditorHunk; readonly state: GameState } {
  const hunkAlloc = allocateEntityId(state, "hunk");
  const picked = pickTemplate(hunkAlloc.state.rng, ticket, templates);
  const rolled = rollBugVariant(hunkAlloc.state, picked.rngState, picked.template);
  const withRng: GameState = { ...hunkAlloc.state, rng: rolled.rngState };
  const fullLines = buildCodeLines(picked.template, ticket.domainSlots, rolled.variant);
  const maxLines = Math.max(MIN_READABLE_DIFF_LINES, effectiveLinesPerHunk(withRng));
  const window = sliceWindow(withRng.rng, fullLines, maxLines, rolled.variant?.lineIndex ?? null);
  const afterWindow: GameState = { ...withRng, rng: window.rngState };
  const bugAlloc = allocateHunkBug(afterWindow, rolled.variant, window.adjustedBugIndex);
  const fileTpl = rolled.variant?.filePathOverride ?? picked.template.filePathTemplate;
  const filePath = interpolateSlots(fileTpl, ticket.domainSlots);
  const staggerSec = computeLaneStaggerSec(bugAlloc.state, laneIndex);
  const diffStat = rolled.variant?.diffStatOverride;
  const riskTag = classifyHunkRisk(ticket, filePath, picked.template.tags, window.lines);
  const hunk: EditorHunk = {
    id: hunkAlloc.id,
    laneIndex,
    ticketId: ticket.id,
    templateId: picked.template.id,
    filePath,
    lines: window.lines,
    status: "streaming",
    streamProgress: ratio(0),
    bug: bugAlloc.bug,
    reviewedByPlayer: false,
    createdAtSec: bugAlloc.state.clock.elapsedSec,
    riskTag,
    ...(staggerSec !== undefined ? { stallRemainingSec: staggerSec } : {}),
    ...(diffStat !== undefined ? { diffStatOverride: diffStat } : {}),
  };
  return { hunk, state: bugAlloc.state };
}
