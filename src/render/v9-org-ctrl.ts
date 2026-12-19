/**
 * V9 §9/§10/§11 Era 3 Org Header Controls (`div.org-ctrl`, replacing `.risk-bar`):
 *  - §10 Squads switcher (`div.squad-seg`, `role="tablist"`, hidden until Squad 2 unlocked)
 *    with roving arrow keys and horizontal swipe on `.org-tiles`;
 *  - §11 Quarterly OKR pill (`button.okr-pill`, hidden until Endless OKR is active) opening the
 *    small OKR modal;
 *  - §9 Routing Playbooks trigger (`button.pb-trigger`) opening the Playbooks bottom sheet.
 */
import { getEndlessOkr } from "../core/content/v9/endless-okrs";
import { selectAgentOrgView, selectEndlessOrgView } from "../core/selectors/v9-selectors";
import type { GameState, QuarterlyOkrState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import type { Dispatch } from "./view";

export interface OrgControlsOptions {
  readonly tilesListEl: HTMLElement;
  readonly tilesListId: string;
  readonly onOpenPlaybooks?: (opener: HTMLElement) => void;
  readonly onOpenOkr?: (opener: HTMLElement) => void;
}

export interface OkrPillModel {
  readonly pctText: string;
  readonly isDone: boolean;
  readonly ariaLabel: string;
}

const SWIPE_MIN_PX = 48;
const SWIPE_AXIS_RATIO = 1.5;

/** Pure OKR pill projection (percentage, done flag, spoken summary) for Vitest & DOM rendering. */
export function buildOkrPillModel(okr: QuarterlyOkrState): OkrPillModel {
  const target = Math.max(1, okr.target);
  const pct = Math.min(100, Math.max(0, Math.round((okr.progress / target) * 100)));
  const zeroSevFailed = okr.okrId === "okr_zero_sev1" && okr.failedIncidentsInQuarter > 0;
  const isDone = okr.progress >= target && !zeroSevFailed;
  const def = getEndlessOkr(okr.okrId);
  const goal = def ? def.goalSummary : okr.title;
  const qLabel = `Q${String(okr.quarterIndex)} OKR`;
  return {
    pctText: `${String(pct)}%`,
    isDone,
    ariaLabel: `${qLabel}: ${okr.title}, ${String(pct)}%. ${goal}`,
  };
}

/** Resolves arrow-key tab navigation across squads, wrapping cleanly. */
export function nextSquadIndex(current: number, count: number, key: string): number | null {
  if (count <= 1) return null;
  if (key === "ArrowRight" || key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (current - 1 + count) % count;
  return null;
}

function buildSquadTab(
  index: number,
  listId: string,
  onPick: (idx: number) => void,
): HTMLButtonElement {
  const tab = button("squad-tab");
  tab.setAttribute("role", "tab");
  tab.setAttribute("aria-selected", "false");
  tab.setAttribute("aria-controls", listId);
  const label = el("span");
  label.append(
    document.createTextNode("S"),
    el("span", "squad-full", "quad "),
    document.createTextNode(String(index + 1)),
  );
  tab.append(label);
  tab.addEventListener("click", () => {
    onPick(index);
  });
  return tab;
}

export class OrgControls {
  readonly element = el("div", "org-ctrl");
  private readonly squadSeg = el("div", "squad-seg");
  private readonly okrBtn: HTMLButtonElement;
  private readonly okrPct: HTMLSpanElement;
  private readonly pbBtn: HTMLButtonElement;
  private squadTabs: HTMLButtonElement[] = [];
  private activeSquad = 0;
  private squadCount = 1;
  private swipeStart: { readonly x: number; readonly y: number; readonly id: number } | null = null;

  constructor(
    private readonly dispatch: Dispatch,
    private readonly options: OrgControlsOptions,
  ) {
    this.squadSeg.setAttribute("role", "tablist");
    this.squadSeg.setAttribute("aria-label", "Squads");
    this.squadSeg.hidden = true;
    this.squadSeg.addEventListener("keydown", this.onSquadKeyDown);

    this.okrBtn = button("chip hit okr-pill");
    this.okrBtn.setAttribute("aria-haspopup", "dialog");
    this.okrBtn.hidden = true;
    this.okrPct = el("span", "num");
    this.okrBtn.append(icon("flag"), this.okrPct, icon("alert", "okr-mut"));
    this.okrBtn.addEventListener("click", () => {
      this.options.onOpenOkr?.(this.okrBtn);
    });

    this.pbBtn = button("tactile-btn tactile-sm pb-trigger");
    this.pbBtn.setAttribute("aria-haspopup", "dialog");
    this.pbBtn.setAttribute("aria-label", "Playbooks");
    this.pbBtn.hidden = true;
    this.pbBtn.append(icon("layers", "icon-sm"), el("span", "pb-lbl", "Playbooks"));
    this.pbBtn.addEventListener("click", () => {
      this.options.onOpenPlaybooks?.(this.pbBtn);
    });

    this.element.append(this.squadSeg, this.okrBtn, this.pbBtn);
    this.options.tilesListEl.addEventListener("pointerdown", this.onTilesPointerDown);
    this.options.tilesListEl.addEventListener("pointerup", this.onTilesPointerUp);
    this.options.tilesListEl.addEventListener("pointercancel", this.onTilesPointerCancel);
  }

  update(state: GameState): void {
    const org = selectAgentOrgView(state);
    const endless = selectEndlessOrgView(state);
    writeHidden(this.pbBtn, !org.routingUnlocked);
    this.syncSquads(endless.multiSquadUnlocked, endless.squads.length, endless.activeSquadIndex);
    this.syncOkr(endless.active ? endless.okr : null);
    const anyVisible = !this.pbBtn.hidden || !this.squadSeg.hidden || !this.okrBtn.hidden;
    writeHidden(this.element, !anyVisible);
  }

  destroy(): void {
    this.squadSeg.removeEventListener("keydown", this.onSquadKeyDown);
    this.options.tilesListEl.removeEventListener("pointerdown", this.onTilesPointerDown);
    this.options.tilesListEl.removeEventListener("pointerup", this.onTilesPointerUp);
    this.options.tilesListEl.removeEventListener("pointercancel", this.onTilesPointerCancel);
    this.element.remove();
  }

  private syncSquads(unlocked: boolean, count: number, activeIndex: number): void {
    const total = unlocked ? Math.max(2, count) : 1;
    this.squadCount = total;
    this.activeSquad = Math.max(0, Math.min(total - 1, activeIndex));
    writeHidden(this.squadSeg, !unlocked);
    writeAttr(this.options.tilesListEl, "data-swipe", unlocked ? "true" : null);
    if (!unlocked) return;
    if (this.squadTabs.length !== total) {
      this.squadTabs = Array.from({ length: total }, (_, idx) =>
        buildSquadTab(idx, this.options.tilesListId, (picked) => {
          this.switchSquad(picked);
        }),
      );
      this.squadSeg.replaceChildren(...this.squadTabs);
    }
    this.squadTabs.forEach((tab, idx) => {
      const selected = idx === this.activeSquad;
      writeAttr(tab, "aria-selected", selected ? "true" : "false");
      writeAttr(tab, "tabindex", selected ? "0" : "-1");
    });
  }

  private syncOkr(okr: QuarterlyOkrState | null): void {
    writeHidden(this.okrBtn, okr === null);
    if (okr === null) return;
    const model = buildOkrPillModel(okr);
    writeText(this.okrPct, model.pctText);
    writeAttr(this.okrBtn, "data-done", model.isDone ? "true" : null);
    writeAttr(this.okrBtn, "aria-label", model.ariaLabel);
  }

  private switchSquad(squadIndex: number): void {
    if (squadIndex === this.activeSquad || squadIndex < 0 || squadIndex >= this.squadCount) return;
    this.dispatch({ type: "SwitchSquad", squadIndex });
  }

  private readonly onSquadKeyDown = (event: KeyboardEvent): void => {
    const next = nextSquadIndex(this.activeSquad, this.squadCount, event.key);
    if (next === null) return;
    event.preventDefault();
    this.switchSquad(next);
    this.squadTabs[next]?.focus();
  };

  private readonly onTilesPointerDown = (event: PointerEvent): void => {
    if (this.squadCount <= 1 || event.button !== 0) return;
    this.swipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };

  private readonly onTilesPointerUp = (event: PointerEvent): void => {
    const start = this.swipeStart;
    this.swipeStart = null;
    if (start?.id !== event.pointerId || this.squadCount <= 1) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * SWIPE_AXIS_RATIO) return;
    const step = dx < 0 ? 1 : -1;
    this.switchSquad((this.activeSquad + step + this.squadCount) % this.squadCount);
  };

  private readonly onTilesPointerCancel = (): void => {
    this.swipeStart = null;
  };
}
