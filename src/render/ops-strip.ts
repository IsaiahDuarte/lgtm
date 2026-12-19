/**
 * Era 2+ Ops Strip: urgent/active action bar only (`The Rewrite` at 100% debt, active Merge Lord
 * burst, or Autopilot offered/running). Hidden whenever none of those 3 actions is live, and
 * passive `.ops-agent` / `.debt-meter` cells stay hidden so only crisp action chips appear.
 * Guarded writes only.
 */
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { AutopilotView } from "./autopilot-view";
import { buildOpsStrip } from "./ops-strip-model";
import type { DebtCellModel, MergeLordModel } from "./ops-strip-model";
import type { Dispatch } from "./view";

const MAX_PIPS = 5;

interface DebtNodes {
  readonly cell: HTMLDivElement;
  readonly meter: HTMLDivElement;
  readonly rewrite: HTMLButtonElement;
}

interface LordNodes {
  readonly cell: HTMLDivElement;
  readonly pips: readonly HTMLElement[];
  readonly badge: HTMLSpanElement;
}

function buildDebt(dispatch: Dispatch): DebtNodes {
  const cell = el("div", "ops-cell debt");
  cell.dataset["pri"] = "3";
  cell.hidden = true;
  const meter = el("div", "debt-meter");
  meter.hidden = true;
  const rewrite = button("tactile-btn tactile-gold tactile-sm rewrite-cta hit");
  rewrite.append(icon("rewrite", "icon-xs"), el("span", "", "The Rewrite"));
  rewrite.addEventListener("click", () => {
    dispatch({ type: "StartRewrite" });
  });
  rewrite.hidden = true;
  cell.append(meter, rewrite);
  return { cell, meter, rewrite };
}

function buildAgent(): HTMLDivElement {
  const cell = el("div", "ops-cell ops-agent");
  cell.dataset["pri"] = "4";
  cell.hidden = true;
  return cell;
}

function buildLord(): LordNodes {
  const cell = el("div", "ops-cell ops-lord");
  cell.dataset["pri"] = "2";
  cell.hidden = true;
  const pipRow = el("span", "ml-pips");
  pipRow.setAttribute("aria-hidden", "true");
  const pips = Array.from({ length: MAX_PIPS }, () => el("i", "ml-pip"));
  pipRow.append(...pips);
  const badge = el("span", "ml-badge num");
  cell.append(icon("merge-lord", "icon-xs"), pipRow, badge);
  return { cell, pips, badge };
}

function renderDebt(nodes: DebtNodes, debt: DebtCellModel | null): void {
  const showRewrite = debt?.canRewrite === true;
  writeHidden(nodes.cell, !showRewrite);
  writeHidden(nodes.meter, true);
  writeHidden(nodes.rewrite, !showRewrite);
}

function renderLord(nodes: LordNodes, lord: MergeLordModel): void {
  writeHidden(nodes.cell, !lord.isActive);
  if (!lord.isActive) return;
  writeAttr(nodes.cell, "data-active", "true");
  writeAttr(nodes.cell, "aria-label", lord.ariaLabel);
  nodes.pips.forEach((pip) => {
    writeHidden(pip, true);
  });
  writeText(nodes.badge, lord.badge);
  writeHidden(nodes.badge, false);
}

export class OpsStrip {
  readonly element = el("div", "ops-strip");
  private readonly debt: DebtNodes;
  private readonly agent = buildAgent();
  private readonly lord = buildLord();
  private readonly autopilot: AutopilotView;

  constructor(dispatch: Dispatch, app: HTMLElement, reducedMotion: () => boolean) {
    this.debt = buildDebt(dispatch);
    this.autopilot = new AutopilotView(dispatch, app, reducedMotion);
    this.element.setAttribute("role", "group");
    this.element.setAttribute("aria-label", "Operations");
    this.lord.cell.setAttribute("role", "img");
    this.element.append(this.debt.cell, this.agent, this.lord.cell, this.autopilot.element);
    this.element.hidden = true;
  }

  update(state: GameState): void {
    const model = buildOpsStrip(state);
    writeHidden(this.element, !model.visible);
    this.autopilot.update(state, model.visible);
    if (!model.visible) return;
    renderDebt(this.debt, model.debt);
    writeHidden(this.agent, true);
    renderLord(this.lord, model.mergeLord);
    const hasAutopilot = !this.autopilot.element.hidden;
    const hasLord = model.mergeLord.isActive;
    const hasRewrite = model.debt?.canRewrite === true;
    const liveCount = Number(hasAutopilot) + Number(hasLord) + Number(hasRewrite);
    writeAttr(this.element, "data-live-count", String(liveCount));
    writeAttr(this.element, "data-has-autopilot", hasAutopilot ? "true" : null);
    writeAttr(this.element, "data-has-lord", hasLord ? "true" : null);
    writeAttr(this.element, "data-has-rewrite", hasRewrite ? "true" : null);
  }

  destroy(): void {
    this.autopilot.destroy();
    this.element.remove();
  }
}
