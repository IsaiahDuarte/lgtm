/**
 * Live Terminal Prompt Composer (`div.prompt-stage`): occupies the editor buffer whenever no hunk
 * is active or streaming (second 0, between hunks, ready-to-open PR, or shipping). Eliminates the
 * empty black void and shows the exact Claude-Code-style prompt queued for the active AI model.
 * Guarded writes only — zero idle DOM churn.
 */
import { getDerivedStats } from "../core/selectors/selectors";
import { selectAct1AutomationView } from "../core/selectors/v9-selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { tokenCostText } from "./dock-types";
import { findTicket, shouldOfferCommit } from "./hunk-meta";
import { changeProgress, isTicketFullyPrompted } from "./objective-model";
import { prNumberOf } from "./pipeline-model";
import { canOpenPullRequest } from "./pipeline-status-model";
import { buildPromptFlavorContext, modelDisplayName, resolveHunkFlavor } from "./prompt-flavor";
import type { PromptFlavorOptions } from "./prompt-flavor";
import { createTierPill } from "./tier-pill";
import type { TierPillView } from "./tier-pill";
import type { Dispatch } from "./view";

export type PromptStageTone = "ready" | "limited" | "commit" | "shipping" | "done";

export interface PromptStageModel {
  readonly tone: PromptStageTone;
  readonly modelName: string;
  readonly costText: string;
  readonly counterText: string;
  /** Prompt line without leading `> ` (rendered beside a styled caret glyph). */
  readonly promptText: string;
  readonly metaText: string;
  readonly showCaret: boolean;
}

const LEADING_CARET = /^>\s*/;

function upcomingPromptText(state: GameState, options: PromptFlavorOptions): string {
  const ticketId = state.sprint.activeTicketId ?? "";
  const upcomingId = `hunk-${String(state.nextEntitySeq)}`;
  const ctx = buildPromptFlavorContext(state, upcomingId, ticketId, "src/index.ts", {
    reducedMotion: options.reducedMotion === true,
    isPostCatch: options.isPostCatch === true,
    uncensored: options.uncensored === true,
  });
  return resolveHunkFlavor(ctx).userPrompt.replace(LEADING_CARET, "");
}

function shippingStageModel(state: GameState, modelName: string): PromptStageModel {
  const pr = state.pipeline.pullRequests[0];
  if (pr) {
    return {
      tone: "shipping",
      modelName,
      costText: "In flight",
      counterText: `PR #${prNumberOf(pr)}`,
      promptText: `PR #${prNumberOf(pr)} is moving through the CI → Prod pipeline…`,
      metaText: "Watch the conveyor below — merge when it reaches Merge.",
      showCaret: false,
    };
  }
  return {
    tone: "done",
    modelName,
    costText: "Idle",
    counterText: "",
    promptText: "All sprint tickets shipped.",
    metaText: "Check Squawk or open your next milestone.",
    showCaret: false,
  };
}

function settledStageModel(state: GameState, modelName: string): PromptStageModel | null {
  const progress = changeProgress(state);
  const ticket = findTicket(state.sprint.activeTicketId);
  const prTag = ticket ? `PR #${String(ticket.number)}` : "PR";
  if (canOpenPullRequest(state) || shouldOfferCommit(state)) {
    const promptText = canOpenPullRequest(state)
      ? `All changes committed — ready to Open ${prTag}`
      : `All ${String(progress.required)} changes approved — ready to Commit & Open ${prTag}`;
    return {
      tone: "commit",
      modelName,
      costText: "Ready",
      counterText: `${String(progress.done)}/${String(progress.required)}`,
      promptText,
      metaText: "Press the green dock key (Space) below to send it down CI → Prod.",
      showCaret: false,
    };
  }
  return isTicketFullyPrompted(state) ? shippingStageModel(state, modelName) : null;
}

/** Pure snapshot of the idle terminal prompt composer (DOM-free for Vitest). */
export function buildPromptStageModel(
  state: GameState,
  options: PromptFlavorOptions = {},
): PromptStageModel {
  const modelName = modelDisplayName(state.model.activeModelId);
  const settled = settledStageModel(state, modelName);
  if (settled !== null) return settled;

  const derived = getDerivedStats(state);
  const progress = changeProgress(state);
  const promptText = upcomingPromptText(state, options);
  const counterText = `Prompt ${String(progress.nextWrite)}/${String(progress.required)}`;
  if (state.currencies.tokens < derived.promptTokenCost) {
    return {
      tone: "limited",
      modelName,
      costText: `Need ${String(Math.ceil(derived.promptTokenCost))} ◆`,
      counterText,
      promptText,
      metaText: "Tokens refilling automatically — next prompt unlocks in a moment.",
      showCaret: false,
    };
  }
  return {
    tone: "ready",
    modelName,
    costText: tokenCostText(derived.promptTokenCost),
    counterText,
    promptText,
    metaText: `Queued for ${modelName} · tap Prompt (Space) below to stream code.`,
    showCaret: options.reducedMotion !== true,
  };
}

export interface PromptStageView {
  readonly element: HTMLDivElement;
  update(
    state: GameState,
    visible: boolean,
    options: {
      readonly reducedMotion: boolean;
      readonly isPostCatch: boolean;
      readonly uncensored?: boolean;
    },
  ): void;
  destroy(): void;
}

interface PromptStageDom {
  readonly root: HTMLDivElement;
  readonly modelPill: HTMLSpanElement;
  readonly modelName: HTMLSpanElement;
  readonly cost: HTMLSpanElement;
  readonly counter: HTMLSpanElement;
  readonly latch: HTMLButtonElement;
  readonly caret: HTMLSpanElement;
  readonly text: HTMLSpanElement;
  readonly copy: HTMLSpanElement;
  readonly cursor: HTMLSpanElement;
  readonly meta: HTMLParagraphElement;
}

const KEYCAP_TOKEN = / \((Space|R)\)/g;

/** Writes meta copy with any ` (Space)` / ` (R)` wrapped in `.kbd-inline` (keyboard-gated). */
function writeMetaWithKeycaps(meta: HTMLParagraphElement, text: string): void {
  if (meta.dataset["raw"] === text) return;
  meta.dataset["raw"] = text;
  const parts: (string | HTMLElement)[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(KEYCAP_TOKEN)) {
    const start = match.index;
    if (start > lastIndex) parts.push(text.slice(lastIndex, start));
    parts.push(el("span", "kbd-inline", match[0]));
    lastIndex = start + match[0].length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  meta.replaceChildren(...parts);
}

function buildPromptLatch(dispatch?: Dispatch): HTMLButtonElement {
  const latch = button("prompt-latch");
  latch.hidden = true;
  latch.setAttribute("aria-pressed", "false");
  latch.setAttribute("aria-label", "Latch prompting");
  latch.setAttribute("aria-keyshortcuts", "L");
  const face = el("span", "prompt-latch-face");
  face.append(icon("lock", "icon-sm"), el("span", "prompt-latch-lbl", "Latch"));
  latch.append(face);
  if (dispatch) {
    latch.addEventListener("click", () => {
      dispatch({ type: "TogglePromptLatch" });
    });
  }
  return latch;
}

function buildPromptStageDom(tierPill: TierPillView | null, dispatch?: Dispatch): PromptStageDom {
  const root = el("div", "prompt-stage");
  root.hidden = true;
  const card = el("div", "prompt-stage-card");
  const head = el("div", "prompt-stage-head");
  const modelPill = el("span", "prompt-stage-model");
  const modelName = el("span", "prompt-stage-model-name");
  modelPill.append(icon("quill", "icon-sm"), modelName);
  const cost = el("span", "prompt-stage-cost num");
  const counter = el("span", "prompt-stage-counter num");
  const latch = buildPromptLatch(dispatch);
  if (tierPill) head.append(modelPill, tierPill.element, cost, counter, latch);
  else head.append(modelPill, cost, counter, latch);

  const line = el("p", "prompt-stage-line");
  const caret = el("span", "prompt-caret", ">");
  caret.setAttribute("aria-hidden", "true");
  const text = el("span", "prompt-stage-text");
  const copy = el("span", "prompt-stage-copy");
  const cursor = el("span", "prompt-cursor");
  cursor.setAttribute("aria-hidden", "true");
  text.append(copy, cursor);
  line.append(caret, text);

  const meta = el("p", "prompt-stage-meta");
  card.append(head, line, meta);
  root.append(card);
  return { root, modelPill, modelName, cost, counter, latch, caret, text, copy, cursor, meta };
}

/** Creates the guarded-write terminal prompt composer shown when the editor has no live hunks. */
export function createPromptStage(dispatch?: Dispatch, onJumpToShop?: () => void): PromptStageView {
  const tierPill = dispatch ? createTierPill(dispatch, onJumpToShop ? { onJumpToShop } : {}) : null;
  const dom = buildPromptStageDom(tierPill, dispatch);
  return {
    element: dom.root,
    update(state, visible, options) {
      writeHidden(dom.root, !visible);
      if (!visible) {
        tierPill?.reset();
        return;
      }
      const model = buildPromptStageModel(state, options);
      const auto = selectAct1AutomationView(state);
      writeAttr(dom.root, "data-tone", model.tone);
      if (tierPill) {
        tierPill.update(state, options.reducedMotion);
        writeHidden(dom.modelPill, !tierPill.element.hidden);
      }
      writeText(dom.modelName, model.modelName);
      writeText(dom.cost, model.costText);
      writeText(dom.counter, model.counterText);
      writeHidden(dom.counter, model.counterText === "");
      writeHidden(dom.latch, !auto.promptLatchUnlocked);
      writeAttr(dom.latch, "aria-pressed", auto.promptLatchActive ? "true" : "false");
      writeAttr(
        dom.latch,
        "aria-label",
        auto.promptLatchActive ? "Release prompt latch" : "Latch prompting",
      );
      writeText(dom.caret, model.tone === "commit" ? "✓" : ">");
      writeText(dom.copy, model.promptText);
      writeHidden(dom.cursor, !model.showCaret);
      writeMetaWithKeycaps(dom.meta, model.metaText);
    },
    destroy() {
      tierPill?.destroy();
    },
  };
}
