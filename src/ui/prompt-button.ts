import { getAct1Model } from "../core/content/models";
import type { GameState } from "../core/state";
import { button, el, icon, shouldIgnoreShortcut, writeAttr, writeClass, writeText } from "./dom";
import { formatCountdown, formatNumber } from "./format";
import { formatModelName } from "./labels";
import type { Dispatch } from "./view";

/** Delay before a held Prompt starts repeating, then the repeat cadence (core rate-limits by tokens). */
const HOLD_REPEAT_DELAY_MS = 380;
const HOLD_REPEAT_INTERVAL_MS = 220;

/** Presentation snapshot of the Prompt bar derived from state (pure; exported for tests). */
export interface PromptStatus {
  readonly cost: number;
  readonly canAfford: boolean;
  readonly resetInSec: number;
  readonly modelName: string;
  /** Every hunk the active ticket needs is already written (core rejects further prompts). */
  readonly isTicketFull: boolean;
  readonly showModel: boolean;
  /** The AI is mid-way through writing a hunk. */
  readonly isStreaming: boolean;
}

/** Derives the Prompt bar's cost, affordability and rate-limit countdown from state. */
export function promptStatus(state: GameState): PromptStatus {
  const model = getAct1Model(state.model.activeModelId);
  const cost = model?.tokenCost ?? 1;
  const { tokens, tokenRefillPerSec } = state.currencies;
  const canAfford = tokens >= cost;
  const missing = Math.max(0, cost - tokens);
  const resetInSec = tokenRefillPerSec > 0 ? missing / tokenRefillPerSec : 0;
  const { sprint, editor } = state;
  const isTicketFull =
    sprint.activeTicketId === null ||
    sprint.hunksCommittedInTicket + editor.hunks.length >= sprint.hunksRequiredForTicket;
  return {
    cost,
    canAfford,
    resetInSec,
    modelName: formatModelName(state.model.activeModelId),
    isTicketFull,
    showModel: state.model.unlockedModelIds.length > 1,
    isStreaming: editor.hunks.some((hunk) => hunk.status === "streaming"),
  };
}

/** Plain-English subtitle under "Prompt": what tapping does right now. */
export function promptSubtitle(status: PromptStatus, resetText: string): string {
  if (!status.canAfford) return `Out of tokens · refills in ${resetText}`;
  if (status.isStreaming) return "AI is writing…";
  if (status.isTicketFull) return "Ticket's code is written";
  return status.showModel ? `${status.modelName} writes the code` : "AI writes the code";
}

/** The dark command-bar Prompt button with hold-to-repeat and the global `Space` shortcut. */
export interface PromptButton {
  readonly element: HTMLDivElement;
  update(state: GameState): void;
  destroy(): void;
}

function buildPromptMarkup(): {
  wrap: HTMLDivElement;
  prompt: HTMLButtonElement;
  sub: HTMLSpanElement;
  cost: HTMLSpanElement;
} {
  const wrap = el("div", "prompt-wrap");
  const prompt = button("prompt");
  const tile = el("span", "tile");
  tile.setAttribute("aria-hidden", "true");
  tile.append(icon("prompt"));
  const sub = el("span", "sub");
  const costWrap = el("span", "cost");
  costWrap.setAttribute("aria-hidden", "true");
  const cost = el("span");
  costWrap.append(icon("token", "icon-sm"), cost);
  const kbd = el("kbd", "kbd-hint", "Space");
  kbd.setAttribute("aria-hidden", "true");
  prompt.append(tile, el("span", "lbl", "Prompt"), sub, costWrap, kbd);
  wrap.append(prompt);
  return { wrap, prompt, sub, cost };
}

/** Wires pointer hold-to-repeat; returns a cleanup that cancels any pending repeat. */
function bindHoldToRepeat(target: HTMLButtonElement, firePrompt: () => void): () => void {
  let delayTimer: ReturnType<typeof setTimeout> | undefined;
  let repeatTimer: ReturnType<typeof setInterval> | undefined;
  const stop = (): void => {
    clearTimeout(delayTimer);
    clearInterval(repeatTimer);
    delayTimer = undefined;
    repeatTimer = undefined;
  };
  const start = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    stop();
    firePrompt();
    delayTimer = setTimeout(() => {
      repeatTimer = setInterval(firePrompt, HOLD_REPEAT_INTERVAL_MS);
    }, HOLD_REPEAT_DELAY_MS);
  };
  target.addEventListener("pointerdown", start);
  for (const type of ["pointerup", "pointercancel", "pointerleave", "blur"] as const) {
    target.addEventListener(type, stop);
  }
  return stop;
}

function renderPrompt(
  nodes: { prompt: HTMLButtonElement; sub: HTMLSpanElement; cost: HTMLSpanElement },
  state: GameState,
): void {
  const status = promptStatus(state);
  const limited = !status.canAfford;
  const resetText = formatCountdown(status.resetInSec);
  const costText = formatNumber(status.cost);
  writeText(nodes.cost, costText);
  writeText(nodes.sub, promptSubtitle(status, resetText));
  writeClass(nodes.prompt, "is-limited", limited);
  writeClass(nodes.prompt, "is-idle", !limited && status.isTicketFull);
  writeAttr(nodes.prompt, "aria-disabled", limited ? "true" : null);
  writeAttr(nodes.prompt, "aria-label", promptAriaLabel(status, resetText, costText));
}

function promptAriaLabel(status: PromptStatus, resetText: string, costText: string): string {
  if (!status.canAfford) {
    return `Prompt, out of tokens. Resets in ${resetText}. Review the queue meanwhile.`;
  }
  if (status.isTicketFull) {
    return "Prompt. This ticket's code is already written; finish reviewing and shipping it first.";
  }
  return `Prompt: the AI writes the next change. Costs ${costText} tokens. Hold to keep prompting.`;
}

/** Global `Space` → Prompt (ignored while typing, in dialogs, or when a button has focus). */
function bindSpaceShortcut(firePrompt: () => void): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== "Space" || shouldIgnoreShortcut(event)) return;
    if (event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    firePrompt();
  };
  document.addEventListener("keydown", onKeyDown);
  return () => {
    document.removeEventListener("keydown", onKeyDown);
  };
}

/** Creates the Prompt command bar (spec-v1.md §2.1: tap or hold to prompt; costs Tokens). */
export function createPromptButton(dispatch: Dispatch): PromptButton {
  const nodes = buildPromptMarkup();
  const firePrompt = (): void => {
    dispatch({ type: "Prompt" });
  };
  const stopHold = bindHoldToRepeat(nodes.prompt, firePrompt);
  // Keyboard activation (Enter / Space on the focused button) arrives as a click with detail 0.
  nodes.prompt.addEventListener("click", (event) => {
    if (event.detail === 0) firePrompt();
  });
  const unbindSpace = bindSpaceShortcut(firePrompt);

  return {
    element: nodes.wrap,
    update(state) {
      renderPrompt(nodes, state);
    },
    destroy() {
      stopHold();
      unbindSpace();
      nodes.wrap.remove();
    },
  };
}
