/**
 * Incident minigame modal (spec-v1.md §6a): a `<dialog>` that opens while an incident is active,
 * cannot be dismissed with Esc, walks triage → choose resolution, then shows a short result card.
 */
import { getBugTypeDef } from "../core/content/bugs";
import type { IncidentState } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { announcementForEvent } from "./announcements";
import type { Announcer } from "./announcer";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import { createIncidentLog } from "./incident-log";
import type { IncidentLog } from "./incident-log";
import {
  RESOLUTION_CHOICES,
  SEVERITY_CHIPS,
  activeIncident,
  findIncidentResolved,
  matchProgressRatio,
  matchProgressText,
  mttrClock,
  resolutionSummary,
} from "./incident-model";
import { createIncidentResult } from "./incident-result";
import type { IncidentResult } from "./incident-result";
import type { UiContext, UiView } from "./view";

const RESULT_VISIBLE_MS = 4000;
let instanceSeq = 0;

type ModalView = "triage" | "choose_resolution" | "result";

interface IncidentParts {
  readonly severity: HTMLSpanElement;
  readonly severityLabel: HTMLSpanElement;
  readonly timer: HTMLSpanElement;
  readonly summary: HTMLParagraphElement;
  readonly code: HTMLElement;
  readonly status: HTMLDivElement;
  readonly meter: HTMLSpanElement;
  readonly progress: HTMLSpanElement;
  readonly triage: HTMLElement;
  readonly resolve: HTMLElement;
  readonly choices: readonly HTMLButtonElement[];
  readonly log: IncidentLog;
}

type HeaderKeys = "severity" | "severityLabel" | "timer";
type HeaderParts = Pick<IncidentParts, HeaderKeys> & { readonly element: HTMLElement };
type BodyParts = Omit<IncidentParts, HeaderKeys> & { readonly element: HTMLDivElement };

function buildHeader(titleId: string): HeaderParts {
  const element = el("header", "modal-head incident-head");
  const alert = el("span", "incident-alert");
  alert.append(icon("alert"));
  const title = el("h2", "modal-title", "Production incident");
  title.id = titleId;
  const severity = el("span", "chip");
  const severityLabel = el("span");
  severity.append(icon("bug"), severityLabel);
  const timerWrap = el("span", "incident-timer");
  const timer = el("span", "num");
  timerWrap.append(el("span", "timer-caption", "MTTR"), timer);
  element.append(alert, title, severity, el("span", "spacer"), timerWrap);
  return { element, severity, severityLabel, timer };
}

function buildChoices(ctx: UiContext): readonly HTMLButtonElement[] {
  return RESOLUTION_CHOICES.map((choice) => {
    const choiceButton = button("incident-choice");
    choiceButton.dataset["resolution"] = choice.resolution;
    const text = el("span", "choice-text");
    text.append(
      el("span", "choice-title", choice.title),
      el("span", "choice-detail", choice.detail),
    );
    choiceButton.append(icon(choice.iconId, "choice-icon"), text);
    choiceButton.addEventListener("click", () => {
      ctx.dispatch({ type: "IncidentChooseResolution", resolution: choice.resolution });
    });
    return choiceButton;
  });
}

function buildBody(ctx: UiContext, summaryId: string): BodyParts {
  const element = el("div", "modal-body incident-body");
  const summary = el("p", "incident-summary");
  summary.id = summaryId;
  const status = el("div", "incident-status");
  const code = el("code", "incident-code");
  const meter = el("span", "meter meter-accent");
  meter.setAttribute("aria-hidden", "true");
  const progress = el("span", "incident-progress num");
  status.append(code, el("span", "spacer"), meter, progress);

  const triage = el("section", "incident-triage");
  const log = createIncidentLog((lineIndex) => {
    ctx.dispatch({ type: "IncidentTapLogLine", lineIndex });
  });
  const hint = el("p", "incident-hint", "Tap every log line that points at the root cause.");
  triage.append(hint, log.element);

  const resolve = el("section", "incident-resolve");
  const choices = buildChoices(ctx);
  const choiceRow = el("div", "incident-choices");
  choiceRow.append(...choices);
  resolve.append(el("h3", "incident-step", "Root cause found. How do you fix it?"), choiceRow);
  element.append(summary, status, triage, resolve);
  return { element, summary, code, status, meter, progress, triage, resolve, choices, log };
}

function renderIncident(parts: IncidentParts, incident: IncidentState, isEasy: boolean): void {
  const chip = SEVERITY_CHIPS[incident.severity];
  writeAttr(parts.severity, "class", chip.className);
  writeText(parts.severityLabel, chip.label);
  writeText(parts.timer, mttrClock(incident.elapsedSec));
  writeText(parts.summary, getBugTypeDef(incident.bugType).incidentSummary);
  writeText(parts.code, incident.errorCode);
  writeStyle(
    parts.meter,
    "--p",
    matchProgressRatio(incident.matchedCount, incident.requiredMatches).toFixed(3),
  );
  writeText(parts.progress, matchProgressText(incident.matchedCount, incident.requiredMatches));
  parts.log.update(incident, isEasy);
}

function announceIncidentEvents(
  announcer: Announcer,
  state: GameState,
  events: readonly DomainEvent[],
): void {
  for (const event of events) {
    if (event.type !== "IncidentTriggered" && event.type !== "IncidentResolved") continue;
    const announcement = announcementForEvent(event, state);
    if (announcement) announcer.announce(announcement.text, announcement.politeness);
  }
}

interface ModalState {
  readonly dialog: HTMLDialogElement;
  readonly parts: IncidentParts;
  readonly result: IncidentResult;
  isIncidentOpen: boolean;
  isResultOpen: boolean;
  currentView: ModalView | null;
  resultTimer: number | null;
}

function setView(modal: ModalState, view: ModalView): void {
  const { parts, result } = modal;
  writeHidden(parts.triage, view !== "triage");
  writeHidden(parts.resolve, view !== "choose_resolution");
  writeHidden(result.element, view !== "result");
  writeHidden(parts.status, view === "result");
  writeClass(modal.dialog, "is-result", view === "result");
  if (view === modal.currentView) return;
  const previous = modal.currentView;
  modal.currentView = view;
  if (view === "choose_resolution") parts.choices[0]?.focus();
  if (view === "result") result.closeButton.focus();
  if (view === "triage" && previous !== null) parts.log.element.querySelector("button")?.focus();
}

function openDialog(modal: ModalState): void {
  if (!modal.dialog.open && modal.dialog.isConnected) modal.dialog.showModal();
}

function clearResultTimer(modal: ModalState): void {
  if (modal.resultTimer !== null) window.clearTimeout(modal.resultTimer);
  modal.resultTimer = null;
}

function closeDialog(modal: ModalState): void {
  modal.currentView = null;
  if (modal.dialog.open) modal.dialog.close();
}

function closeResult(modal: ModalState): void {
  clearResultTimer(modal);
  modal.isResultOpen = false;
  closeDialog(modal);
}

function showResult(modal: ModalState, event: Parameters<typeof resolutionSummary>[0]): void {
  modal.isIncidentOpen = false;
  modal.isResultOpen = true;
  modal.result.show(resolutionSummary(event));
  openDialog(modal);
  setView(modal, "result");
  clearResultTimer(modal);
  modal.resultTimer = window.setTimeout(() => {
    closeResult(modal);
  }, RESULT_VISIBLE_MS);
}

function showIncident(modal: ModalState, incident: IncidentState, isEasy: boolean): void {
  if (modal.isResultOpen) clearResultTimer(modal);
  modal.isResultOpen = false;
  modal.isIncidentOpen = true;
  writeClass(modal.dialog, "is-easy", isEasy);
  renderIncident(modal.parts, incident, isEasy);
  openDialog(modal);
  setView(modal, incident.phase);
}

function createModalState(ctx: UiContext): ModalState {
  instanceSeq += 1;
  const titleId = `incident-title-${String(instanceSeq)}`;
  const summaryId = `incident-summary-${String(instanceSeq)}`;
  const dialog = el("dialog", "modal incident-modal");
  dialog.setAttribute("aria-labelledby", titleId);
  dialog.setAttribute("aria-describedby", summaryId);
  const header = buildHeader(titleId);
  const body = buildBody(ctx, summaryId);
  const result = createIncidentResult(() => {
    closeResult(modal);
  });
  body.element.append(result.element);
  dialog.append(header.element, body.element);
  const modal: ModalState = {
    dialog,
    parts: { ...header, ...body },
    result,
    isIncidentOpen: false,
    isResultOpen: false,
    currentView: null,
    resultTimer: null,
  };
  return modal;
}

/** Creates the incident modal; mount `element` anywhere (it opens in the top layer via showModal). */
export function createIncidentModal(ctx: UiContext, announcer: Announcer): UiView {
  const modal = createModalState(ctx);
  const { dialog } = modal;
  const onCancel = (event: Event): void => {
    if (modal.isIncidentOpen) event.preventDefault();
  };
  const onClose = (): void => {
    if (modal.isResultOpen) closeResult(modal);
  };
  dialog.addEventListener("cancel", onCancel);
  dialog.addEventListener("close", onClose);

  return {
    element: dialog,
    update(state, events) {
      announceIncidentEvents(announcer, state, events);
      const incident = activeIncident(state);
      const resolved = findIncidentResolved(events);
      if (incident) showIncident(modal, incident, state.settings.easyMode);
      else if (resolved) showResult(modal, resolved);
      else if (modal.isIncidentOpen) {
        modal.isIncidentOpen = false;
        closeDialog(modal);
      }
    },
    destroy() {
      clearResultTimer(modal);
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("close", onClose);
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
