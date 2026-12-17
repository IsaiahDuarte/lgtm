/**
 * Active PR Progress Header (`div.tabstrip.active-pr`): unmistakable `PR #N` mono accent pill
 * (flips to `--ok` when all prompts are ready) + bold title, model chip, Flow mug, optional
 * trailing pill (`Review queue (N)` / `Queue N`), plus tri-state segmented prompt pips (or
 * dual-fill meter for > 12 prompts), crisp counter, and projected payout preview.
 */
import { getDerivedStats } from "../core/selectors/selectors";
import type { ActiveTicketPreview } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import type { FlowMugModel } from "./editor-flow";
import { flowMugModel } from "./editor-flow";
import { findTicket, modelDisplayName, ticketLabel } from "./hunk-meta";
import type { ChangeProgress } from "./objective-model";
import {
  MAX_PROMPT_PIPS,
  changeProgress,
  formatPayoutPreview,
  promptProgressText,
} from "./objective-model";
import type { Dispatch } from "./view";

/** Ticket bar handle; `update` performs guarded writes only. */
export interface TabStripView {
  readonly element: HTMLDivElement;
  update(state: GameState): void;
}

interface PayoutParts {
  readonly root: HTMLSpanElement;
  readonly desktopLead: HTMLSpanElement;
  readonly desktopRate: HTMLSpanElement;
  readonly compactLead: HTMLSpanElement;
  readonly compactRate: HTMLSpanElement;
  readonly friChip: HTMLSpanElement;
}

interface TabStripParts {
  readonly ticketId: HTMLSpanElement;
  readonly ticketTitle: HTMLSpanElement;
  readonly progress: HTMLDivElement;
  readonly pipsWrap: HTMLSpanElement;
  readonly pips: readonly HTMLElement[];
  readonly dualMeter: HTMLSpanElement;
  readonly progressText: HTMLSpanElement;
  readonly payout: PayoutParts;
  readonly modelChip: HTMLSpanElement;
  readonly modelName: HTMLSpanElement;
  readonly mug: HTMLButtonElement;
  readonly mugText: HTMLSpanElement;
}

function buildMug(mugText: HTMLSpanElement): HTMLButtonElement {
  const mug = button("flow-mug");
  const ring = el("span", "ring");
  ring.setAttribute("aria-hidden", "true");
  ring.append(icon("mug"));
  mugText.setAttribute("aria-hidden", "true");
  mug.append(ring, mugText);
  return mug;
}

function buildPayout(): PayoutParts {
  const root = el("span", "ticket-payout num");
  root.setAttribute("role", "img");
  const desktop = el("span", "payout-full");
  desktop.setAttribute("aria-hidden", "true");
  const desktopLead = el("span", "payout-lead");
  const desktopRate = el("span", "payout-rate");
  desktop.append(desktopLead, desktopRate);
  const compact = el("span", "payout-compact");
  compact.setAttribute("aria-hidden", "true");
  const compactLead = el("span", "payout-lead");
  const compactRate = el("span", "payout-rate");
  compact.append(compactLead, compactRate);
  const friChip = el("span", "payout-fri", "2× Fri");
  friChip.setAttribute("aria-hidden", "true");
  friChip.hidden = true;
  root.append(desktop, compact, friChip);
  return { root, desktopLead, desktopRate, compactLead, compactRate, friChip };
}

function buildParts(): TabStripParts {
  const mugText = el("span", "mug-text");
  const pipsWrap = el("span", "pr-pips");
  pipsWrap.setAttribute("aria-hidden", "true");
  const pips = Array.from({ length: MAX_PROMPT_PIPS }, () => el("i", "pr-pip"));
  pipsWrap.append(...pips);
  const dualMeter = el("span", "pr-dual-meter");
  dualMeter.setAttribute("aria-hidden", "true");
  dualMeter.hidden = true;
  const modelName = el("span");
  const modelChip = el("span", "model-chip");
  modelChip.append(icon("quill", "icon-sm"), modelName);
  return {
    ticketId: el("span", "tid pr-badge"),
    ticketTitle: el("span", "ticket-title"),
    progress: el("div", "ticket-progress"),
    pipsWrap,
    pips,
    dualMeter,
    progressText: el("span", "progress-count num"),
    payout: buildPayout(),
    modelChip,
    modelName,
    mug: buildMug(mugText),
    mugText,
  };
}

function writeMug(parts: TabStripParts, model: FlowMugModel, meter: number): void {
  writeHidden(parts.mug, meter <= 0 && !model.isActive);
  writeStyle(parts.mug, "--fill", model.fill);
  writeClass(parts.mug, "is-ready", model.isReady);
  writeClass(parts.mug, "is-active", model.isActive);
  writeAttr(parts.mug, "aria-label", model.label);
  writeAttr(parts.mug, "aria-disabled", model.isReady ? null : "true");
  writeText(parts.mugText, model.isReady ? "Flow ready" : model.text);
}

function pipState(index: number, progress: ChangeProgress): "done" | "gen" | "left" {
  if (index < progress.done) return "done";
  if (index < progress.generated) return "gen";
  return "left";
}

function writePips(parts: TabStripParts, progress: ChangeProgress, isReady: boolean): void {
  const usePips = progress.required <= MAX_PROMPT_PIPS;
  writeHidden(parts.pipsWrap, !usePips);
  writeHidden(parts.dualMeter, usePips);
  if (usePips) {
    writeAttr(parts.pipsWrap, "data-ready", isReady ? "true" : null);
    parts.pips.forEach((pip, index) => {
      const hidden = index >= progress.required;
      writeHidden(pip, hidden);
      if (!hidden) writeAttr(pip, "data-pip", pipState(index, progress));
    });
    return;
  }
  const doneRatio = progress.required > 0 ? progress.done / progress.required : 0;
  const genRatio = progress.required > 0 ? progress.generated / progress.required : 0;
  writeAttr(parts.dualMeter, "data-ready", isReady ? "true" : null);
  writeStyle(parts.dualMeter, "--done", doneRatio.toFixed(3));
  writeStyle(parts.dualMeter, "--gen", genRatio.toFixed(3));
}

function writePayout(payout: PayoutParts, preview: ActiveTicketPreview | null): void {
  writeHidden(payout.root, preview === null);
  if (preview === null) return;
  const copy = formatPayoutPreview(preview);
  writeText(payout.desktopLead, copy.desktopLead);
  writeText(payout.desktopRate, copy.desktopRate);
  writeText(payout.compactLead, copy.compactLead);
  writeText(payout.compactRate, copy.compactRate);
  writeHidden(payout.friChip, !copy.isFridayDeploy);
  writeAttr(payout.root, "aria-label", copy.ariaLabel);
}

function writeTicket(parts: TabStripParts, state: GameState): void {
  const label = ticketLabel(findTicket(state.sprint.activeTicketId));
  const progress = changeProgress(state);
  const isReady = progress.hasTicket && progress.done >= progress.required;
  writeHidden(parts.ticketId, label.tid === "");
  writeText(parts.ticketId, label.tid ? `PR ${label.tid}` : "");
  writeAttr(parts.ticketId, "data-ready", isReady ? "true" : null);
  writeText(parts.ticketTitle, label.title || "All tickets shipped");
  writeHidden(parts.progress, !progress.hasTicket);
  if (!progress.hasTicket) return;
  const text = promptProgressText(progress);
  writePips(parts, progress, isReady);
  writeText(parts.progressText, text);
  writeAttr(parts.progressText, "data-ready", isReady ? "true" : null);
  writePayout(parts.payout, getDerivedStats(state).activeTicketPreview);
  writeAttr(parts.progress, "aria-label", `${text}. Approve all prompts to open this PR.`);
}

/** Creates the Active PR Progress Header; Flow mug dispatches `TriggerFlowState` when ready. */
export function createTabStrip(
  dispatch: Dispatch,
  trailing: HTMLElement | null = null,
): TabStripView {
  const parts = buildParts();
  const element = el("div", "tabstrip active-pr");
  const top = el("div", "ticket-row");
  const ticket = el("span", "ticket");
  ticket.append(parts.ticketId, parts.ticketTitle);
  top.append(ticket, parts.modelChip, parts.mug);
  if (trailing) top.append(trailing);
  const meterGroup = el("span", "progress-left");
  meterGroup.append(parts.pipsWrap, parts.dualMeter, parts.progressText);
  parts.progress.setAttribute("role", "group");
  parts.progress.append(meterGroup, parts.payout.root);
  element.append(top, parts.progress);
  let isReady = false;
  parts.mug.addEventListener("click", () => {
    if (isReady) dispatch({ type: "TriggerFlowState" });
  });
  return {
    element,
    update(state) {
      writeTicket(parts, state);
      writeHidden(parts.modelChip, state.model.unlockedModelIds.length < 2);
      writeText(parts.modelName, modelDisplayName(state.model.activeModelId));
      const model = flowMugModel(state.flow);
      isReady = model.isReady;
      writeMug(parts, model, state.flow.meter);
    },
  };
}
