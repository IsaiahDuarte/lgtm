/**
 * Routing Playbooks bottom sheet (`dialog.modal.is-sheet.pb-sheet`, Spec §9).
 * Renders 4 risk-class rows (`Boilerplate` / `Feature` / `Risky` / `Migration`) × 4 tactile
 * latching playbook radios (`Ship It` / `Two-Key` / `Fan-out` / `Gatekeeper`) with roving arrow
 * keys and a fixed 2-line `.pb-readout`. Dispatches `{ type: "SetPlaybookRouting" }`.
 */
import { PLAYBOOKS, TICKET_RISK_CLASS_LIST } from "../core/content/v9/playbooks";
import type { PlaybookId, TicketRiskClass } from "../core/content/v9/playbooks";
import { selectAgentOrgView } from "../core/selectors/v9-selectors";
import type { GameState, PlaybookRoutingMap } from "../core/state";
import { button, el, icon, writeAttr, writeText } from "./dom";
import type { SpriteIconId } from "./icon-ids";
import { nextTabIndex } from "./tablist";
import type { UiContext, UiView } from "./view";

export interface PlaybooksSheetView extends UiView {
  open(opener?: HTMLElement | null): void;
  close(): void;
}

interface PlaybookKeySpec {
  readonly id: PlaybookId;
  readonly attr: "ship" | "two" | "fan" | "gate";
  readonly colLabel: string;
  readonly shortLabel: string;
  readonly iconId: SpriteIconId;
}

const PLAYBOOK_SPECS: readonly PlaybookKeySpec[] = [
  { id: "ship_it", attr: "ship", colLabel: "Ship It", shortLabel: "Ship", iconId: "rocket" },
  { id: "two_key", attr: "two", colLabel: "Two-Key", shortLabel: "2-Key", iconId: "key" },
  { id: "fan_out", attr: "fan", colLabel: "Fan-out", shortLabel: "Fan", iconId: "users" },
  { id: "gatekeeper", attr: "gate", colLabel: "Gatekeeper", shortLabel: "Gate", iconId: "shield" },
];

/** Formats the fixed-height `.pb-readout` line summarizing a risk class + playbook trade-off. */
export function formatPlaybookReadout(riskClass: TicketRiskClass, playbook: PlaybookId): string {
  const riskLabel =
    TICKET_RISK_CLASS_LIST.find((item) => item.id === riskClass)?.label ?? riskClass;
  const def = PLAYBOOKS[playbook];
  const speed = `${def.speedMult.toFixed(2).replace(/\.?0+$/, "")}× speed`;
  const tokens = `${def.tokenCostMult.toFixed(2).replace(/\.?0+$/, "")}× tokens`;
  const review =
    def.requiredReviewers === 0
      ? "skips agent review"
      : `${String(def.requiredReviewers)} ${def.requiredReviewers === 1 ? "reviewer" : "reviewers"}`;
  return `${riskLabel} → ${def.name}: ${speed} · ${tokens} · ${review}`;
}

interface RowBinding {
  readonly riskClass: TicketRiskClass;
  readonly group: HTMLDivElement;
  readonly buttons: readonly { readonly id: PlaybookId; readonly btn: HTMLButtonElement }[];
}

function buildRow(
  riskClass: TicketRiskClass,
  label: string,
  rowIndex: number,
  onSelect: (riskClass: TicketRiskClass, playbook: PlaybookId) => void,
  onFocusRow: (riskClass: TicketRiskClass, playbook: PlaybookId) => void,
): { readonly lbl: HTMLSpanElement; readonly binding: RowBinding } {
  const lblId = `pb-r${String(rowIndex + 1)}`;
  const lbl = el("span", "pb-row-lbl", label);
  lbl.id = lblId;
  const group = el("div", "pb-row");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-labelledby", lblId);

  const buttons = PLAYBOOK_SPECS.map((spec) => {
    const btn = button("tactile-btn tactile-sm pb-key");
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", "false");
    btn.setAttribute("aria-label", spec.colLabel);
    btn.tabIndex = -1;
    btn.dataset["p"] = spec.attr;
    btn.append(icon(spec.iconId, "icon-sm"), el("span", "pb-key-lbl", spec.shortLabel));
    btn.addEventListener("click", () => {
      onSelect(riskClass, spec.id);
    });
    btn.addEventListener("focus", () => {
      onFocusRow(riskClass, spec.id);
    });
    group.append(btn);
    return { id: spec.id, btn };
  });

  return { lbl, binding: { riskClass, group, buttons } };
}

function bindRowKeys(
  binding: RowBinding,
  getCurrent: (riskClass: TicketRiskClass) => PlaybookId,
  onSelect: (riskClass: TicketRiskClass, playbook: PlaybookId) => void,
): void {
  binding.group.addEventListener("keydown", (event) => {
    const current = getCurrent(binding.riskClass);
    const idx = binding.buttons.findIndex((item) => item.id === current);
    const next = nextTabIndex(idx, binding.buttons.length, event.key, "horizontal");
    const target = next === null ? undefined : binding.buttons[next];
    if (!target) return;
    event.preventDefault();
    onSelect(binding.riskClass, target.id);
    target.btn.focus();
  });
}

function buildDialogNodes(
  onClose: () => void,
  getCurrent: (riskClass: TicketRiskClass) => PlaybookId,
  onSelect: (riskClass: TicketRiskClass, playbook: PlaybookId) => void,
  onFocusRow: (riskClass: TicketRiskClass, playbook: PlaybookId) => void,
): {
  readonly dialog: HTMLDialogElement;
  readonly rows: readonly RowBinding[];
  readonly readout: HTMLParagraphElement;
} {
  const dialog = el("dialog", "modal is-sheet pb-sheet");
  dialog.setAttribute("aria-labelledby", "pb-sheet-title");
  const head = el("header", "modal-head");
  const title = el("h2", "modal-title", "Routing Playbooks");
  title.id = "pb-sheet-title";
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close Routing Playbooks");
  closeBtn.append(icon("x", "icon-sm"));
  closeBtn.addEventListener("click", onClose);
  head.append(icon("layers", "icon-sm"), title, el("span", "spacer"), closeBtn);

  const grid = el("div", "pb-grid");
  const corner = el("span", "pb-col");
  corner.setAttribute("aria-hidden", "true");
  grid.append(corner, ...PLAYBOOK_SPECS.map((spec) => el("span", "pb-col", spec.colLabel)));

  const rows: RowBinding[] = [];
  for (let i = 0; i < TICKET_RISK_CLASS_LIST.length; i += 1) {
    const risk = TICKET_RISK_CLASS_LIST[i];
    if (!risk) continue;
    const { lbl, binding } = buildRow(risk.id, risk.label, i, onSelect, onFocusRow);
    bindRowKeys(binding, getCurrent, onSelect);
    grid.append(lbl, binding.group);
    rows.push(binding);
  }

  const readout = el("p", "pb-readout");
  readout.setAttribute("aria-live", "polite");
  const body = el("div", "modal-body");
  body.append(grid, readout);
  dialog.append(head, body);
  return { dialog, rows, readout };
}

class PlaybooksSheetController implements PlaybooksSheetView {
  readonly element: HTMLDialogElement;
  private readonly rows: readonly RowBinding[];
  private readonly readout: HTMLParagraphElement;
  private routing: PlaybookRoutingMap = {
    boilerplate: "ship_it",
    feature: "fan_out",
    risky: "gatekeeper",
    migration: "two_key",
  };
  private focusRisk: TicketRiskClass = "risky";
  private opener: HTMLElement | null = null;

  constructor(private readonly ctx: UiContext) {
    const built = buildDialogNodes(
      () => {
        this.close();
      },
      (riskClass) => this.routing[riskClass],
      (riskClass, playbook) => {
        this.selectPlaybook(riskClass, playbook);
      },
      (riskClass, playbook) => {
        this.focusRisk = riskClass;
        writeText(this.readout, formatPlaybookReadout(riskClass, playbook));
      },
    );
    this.element = built.dialog;
    this.rows = built.rows;
    this.readout = built.readout;
    this.element.addEventListener("click", this.onBackdropClick);
    this.element.addEventListener("close", this.onCloseEvent);
    this.syncRadios();
  }

  open(opener?: HTMLElement | null): void {
    const fallback = document.activeElement;
    this.opener = opener ?? (fallback instanceof HTMLElement ? fallback : null);
    this.syncRadios();
    if (!this.element.isConnected) document.body.append(this.element);
    if (!this.element.open) this.element.showModal();
    const firstChecked = this.rows[0]?.buttons.find(
      (item) => item.id === this.routing[this.rows[0]?.riskClass ?? "boilerplate"],
    );
    firstChecked?.btn.focus();
  }

  close(): void {
    if (this.element.open) this.element.close();
  }

  update(state: GameState): void {
    this.routing = selectAgentOrgView(state).routing;
    if (this.element.open) this.syncRadios();
  }

  destroy(): void {
    this.element.removeEventListener("click", this.onBackdropClick);
    this.element.removeEventListener("close", this.onCloseEvent);
    this.close();
    this.element.remove();
  }

  private selectPlaybook(riskClass: TicketRiskClass, playbook: PlaybookId): void {
    this.focusRisk = riskClass;
    this.routing = { ...this.routing, [riskClass]: playbook };
    this.syncRadios();
    this.ctx.dispatch({ type: "SetPlaybookRouting", riskClass, playbook });
  }

  private syncRadios(): void {
    for (const row of this.rows) {
      const active = this.routing[row.riskClass];
      for (const item of row.buttons) {
        const checked = item.id === active;
        writeAttr(item.btn, "aria-checked", checked ? "true" : "false");
        writeAttr(item.btn, "tabindex", checked ? "0" : "-1");
      }
    }
    writeText(this.readout, formatPlaybookReadout(this.focusRisk, this.routing[this.focusRisk]));
  }

  private readonly onBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.element) this.close();
  };

  private readonly onCloseEvent = (): void => {
    if (this.opener?.isConnected) this.opener.focus();
    this.opener = null;
  };
}

/** Creates the V9 Routing Playbooks bottom sheet (`dialog.modal.is-sheet.pb-sheet`). */
export function createPlaybooksSheet(ctx: UiContext): PlaybooksSheetView {
  return new PlaybooksSheetController(ctx);
}
