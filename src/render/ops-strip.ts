/**
 * Era 2+ Ops Strip (spec §3.2.2): one `--ops-strip-h` row of hairline-separated cells under the PR
 * card: Tech Debt meter (or the gold `⟲ The Rewrite` key at 100 %), the agent pill, Merge Lord
 * pips / badge, and the Autopilot cell. It is hidden (and skips writes) in Era 1 and the finale.
 * It scrolls horizontally instead of truncating at large text. Guarded writes only.
 */
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { AutopilotView } from "./autopilot-view";
import { MAX_AGENT_DOTS, buildOpsStrip } from "./ops-strip-model";
import type { AgentPillModel, DebtCellModel, MergeLordModel } from "./ops-strip-model";
import type { Dispatch } from "./view";

const MAX_PIPS = 5;

interface DebtNodes {
  readonly cell: HTMLDivElement;
  readonly meter: HTMLDivElement;
  readonly pct: HTMLSpanElement;
  readonly rewrite: HTMLButtonElement;
}

interface AgentNodes {
  readonly cell: HTMLDivElement;
  readonly dots: readonly HTMLElement[];
  readonly more: HTMLSpanElement;
  readonly model: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  readonly queued: HTMLSpanElement;
}

interface LordNodes {
  readonly cell: HTMLDivElement;
  readonly pips: readonly HTMLElement[];
  readonly badge: HTMLSpanElement;
}

function buildDebt(dispatch: Dispatch): DebtNodes {
  const cell = el("div", "ops-cell debt");
  cell.dataset["pri"] = "5";
  const meter = el("div", "debt-meter");
  meter.setAttribute("role", "meter");
  meter.setAttribute("aria-valuemin", "0");
  meter.setAttribute("aria-valuemax", "100");
  const track = el("span", "debt-track");
  track.append(el("i", "debt-fill"));
  const pct = el("span", "debt-pct num");
  meter.append(icon("debt", "icon-xs"), el("span", "debt-lbl", "Debt"), track, pct);
  const rewrite = button("tactile-btn tactile-gold tactile-sm rewrite-cta hit");
  rewrite.append(icon("rewrite", "icon-xs"), el("span", "", "The Rewrite"));
  rewrite.addEventListener("click", () => {
    dispatch({ type: "StartRewrite" });
  });
  rewrite.hidden = true;
  cell.append(meter, rewrite);
  return { cell, meter, pct, rewrite };
}

function buildAgent(): AgentNodes {
  const cell = el("div", "ops-cell ops-agent");
  cell.dataset["pri"] = "4";
  const stack = el("span", "ops-avatars");
  stack.setAttribute("aria-hidden", "true");
  const dots = Array.from({ length: MAX_AGENT_DOTS }, () => el("i", "ops-av"));
  const more = el("span", "ops-av-more num");
  stack.append(...dots, more);
  const model = el("span", "ops-model");
  const status = el("span", "ops-status");
  const queued = el("span", "ops-queued num");
  queued.dataset["pri"] = "6";
  cell.append(stack, model, status, queued);
  return { cell, dots, more, model, status, queued };
}

function buildLord(): LordNodes {
  const cell = el("div", "ops-cell ops-lord");
  cell.dataset["pri"] = "2";
  const pipRow = el("span", "ml-pips");
  pipRow.setAttribute("aria-hidden", "true");
  const pips = Array.from({ length: MAX_PIPS }, () => el("i", "ml-pip"));
  pipRow.append(...pips);
  const badge = el("span", "ml-badge num");
  cell.append(icon("merge-lord", "icon-xs"), pipRow, badge);
  return { cell, pips, badge };
}

function renderDebt(nodes: DebtNodes, debt: DebtCellModel | null): void {
  writeHidden(nodes.cell, debt === null);
  if (debt === null) return;
  writeAttr(nodes.cell, "data-pri", debt.canRewrite ? "3" : "5");
  writeHidden(nodes.meter, debt.canRewrite);
  writeHidden(nodes.rewrite, !debt.canRewrite);
  writeAttr(nodes.meter, "aria-valuenow", String(debt.pct));
  writeAttr(nodes.meter, "aria-label", debt.ariaLabel);
  writeAttr(nodes.cell, "data-tone", debt.tone);
  writeAttr(nodes.cell, "data-hazard", debt.isHazard ? "true" : null);
  writeStyle(nodes.cell, "--debt-fill", debt.fill);
  writeText(nodes.pct, debt.pctText);
}

function renderAgent(nodes: AgentNodes, agent: AgentPillModel): void {
  nodes.dots.forEach((dot, index) => {
    writeHidden(dot, index >= agent.dots);
  });
  writeHidden(nodes.more, agent.extra === 0);
  writeText(nodes.more, `+${String(agent.extra)}`);
  writeText(nodes.model, agent.modelName);
  writeText(nodes.status, agent.statusText);
  writeAttr(nodes.cell, "data-status", agent.status);
  writeText(nodes.queued, agent.queuedText);
  writeHidden(nodes.queued, agent.queued === 0);
}

function renderLord(nodes: LordNodes, lord: MergeLordModel): void {
  writeHidden(nodes.cell, !lord.visible);
  if (!lord.visible) return;
  writeAttr(nodes.cell, "data-active", lord.isActive ? "true" : null);
  writeAttr(nodes.cell, "aria-label", lord.ariaLabel);
  nodes.pips.forEach((pip, index) => {
    const lit = lord.pips[index];
    writeHidden(pip, lit === undefined || lord.isActive);
    writeAttr(pip, "data-on", lit === true ? "true" : null);
  });
  writeText(nodes.badge, lord.badge);
  writeHidden(nodes.badge, !lord.isActive);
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
    this.element.append(this.debt.cell, this.agent.cell, this.lord.cell, this.autopilot.element);
    this.element.hidden = true;
  }

  update(state: GameState): void {
    const model = buildOpsStrip(state);
    writeHidden(this.element, !model.visible);
    this.autopilot.update(state, model.visible);
    if (!model.visible) return;
    renderDebt(this.debt, model.debt);
    renderAgent(this.agent, model.agent);
    renderLord(this.lord, model.mergeLord);
    const hasAutopilot = !this.autopilot.element.hidden;
    const hasLord = model.mergeLord.visible;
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
