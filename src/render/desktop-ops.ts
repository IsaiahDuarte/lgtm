/**
 * Desktop left-rail Ops & Prod Health card (`section.ops-card`): live telemetry for Shipping/CI PRs
 * (with 4-stage pips and quick Merge/Fix buttons), Prod Health (users vs server capacity bar,
 * latent bugs, ARR/min), and active AI Model + interactive Flow mug.
 */
import type { Command } from "../core/commands";
import { CORE_TUNING } from "../core/content/events";
import type { BugCatcher, PipelineStage, PullRequest } from "../core/domain-types";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import type { FlowMugModel } from "./editor-flow";
import { flowMugModel } from "./editor-flow";
import { findTicket, modelDisplayName } from "./hunk-meta";
import { formatShortDuration, prNumberOf } from "./pipeline-model";
import { PR_STEPS } from "./pr-strip-model";
import type { Dispatch, RenderContext, RenderView } from "./view";

const [MAX_VISIBLE_PRS, SECONDS_PER_MINUTE, CAPACITY_WARN_RATIO, BUGS_DANGER_THRESHOLD] = [
  3, 60, 0.7, 3,
] as const;
const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const STAGE_STEP: Readonly<Record<PipelineStage, number>> = {
  ci: 0,
  review: 1,
  merge: 2,
  deploy: 3,
};
const MANUAL_STAGE: Readonly<Record<PipelineStage, readonly [string, string]>> = {
  ci: ["Ready for CI", "Run CI"],
  review: ["Ready for approval", "Approve"],
  merge: ["Ready to merge", "Merge"],
  deploy: ["Ready to deploy", "Deploy"],
};
const BOUNCE_BY: Readonly<Record<BugCatcher, string>> = {
  ci: "in CI",
  priya: "by Priya",
  bot: "by review bot",
};

export interface OpsPrItem {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly status: string;
  readonly step: number;
  readonly tone: "moving" | "action" | "bounced";
  readonly action: { readonly label: string; readonly command: Command } | null;
}

export interface DesktopOpsModel {
  readonly prs: readonly OpsPrItem[];
  readonly totalPrs: number;
  readonly extraPrs: number;
  readonly usersText: string;
  readonly capacityRatio: number;
  readonly capacityTone: "ok" | "warn" | "over";
  readonly bugsText: string;
  readonly bugsTone: "ok" | "warn" | "danger";
  readonly hasIncident: boolean;
  readonly arrPerMinText: string;
  readonly isEarning: boolean;
  readonly modelName: string;
  readonly promptCostText: string;
  readonly swarmLanesText: string;
  readonly flow: FlowMugModel;
}

const fmtCompact = (v: number): string =>
  Number.isFinite(v) ? COMPACT.format(Math.max(0, Math.floor(v))) : "0";

const prPriority = (pr: PullRequest): number => {
  if (pr.status === "bounced") return 0;
  return pr.status === "waiting_manual" ? 1 : 2;
};

function prMovingStatus(pr: PullRequest): string {
  const time = formatShortDuration(pr.stageRemainingSec);
  if (pr.stage === "ci") {
    return pr.ciChecksTotal <= 0
      ? `CI ${time}`
      : `Tests ${String(Math.min(pr.ciChecksPassed, pr.ciChecksTotal))}/${String(pr.ciChecksTotal)}`;
  }
  if (pr.stage === "review") return pr.reviewer === "priya" ? `Priya ${time}` : `Review ${time}`;
  return pr.stage === "merge" ? `Merging ${time}` : `Deploy ${time}`;
}

function buildPrItem(state: GameState, pr: PullRequest): OpsPrItem {
  const label = `PR #${prNumberOf(pr)}`;
  const title = findTicket(pr.ticketId)?.title ?? label;
  const step = STAGE_STEP[pr.stage];
  if (pr.status === "bounced") {
    const flaky = pr.bounce?.isFlaky === true;
    const status = flaky
      ? "Flaky CI"
      : `Bug caught ${pr.bounce ? BOUNCE_BY[pr.bounce.caughtBy] : "in CI"}`;
    const canFix = state.currencies.tokens >= CORE_TUNING.pipeline.bouncedPrFixTokenCost;
    const action = canFix
      ? { label: flaky ? "Retry" : "Fix", command: { type: "FixBouncedPr" as const, prId: pr.id } }
      : null;
    return { id: pr.id, label, title, status, step, tone: "bounced", action };
  }
  if (pr.status === "waiting_manual") {
    const [status, verb] = MANUAL_STAGE[pr.stage];
    const action = { label: verb, command: { type: "ManualAdvancePr" as const, prId: pr.id } };
    return { id: pr.id, label, title, status, step, tone: "action", action };
  }
  return {
    id: pr.id,
    label,
    title,
    status: prMovingStatus(pr),
    step,
    tone: "moving",
    action: null,
  };
}

function capacityTone(users: number, serverCap: number): "ok" | "warn" | "over" {
  if (serverCap <= 0) return "ok";
  if (users > serverCap) return "over";
  return users / serverCap >= CAPACITY_WARN_RATIO ? "warn" : "ok";
}
function bugsTone(count: number, hasIncident: boolean): "ok" | "warn" | "danger" {
  if (hasIncident || count >= BUGS_DANGER_THRESHOLD) return "danger";
  return count > 0 ? "warn" : "ok";
}

export function buildDesktopOpsModel(state: GameState): DesktopOpsModel {
  const derived = getDerivedStats(state);
  const sortedPrs = [...state.pipeline.pullRequests].sort((a, b) => {
    const pDiff = prPriority(a) - prPriority(b);
    return pDiff !== 0 ? pDiff : STAGE_STEP[b.stage] - STAGE_STEP[a.stage];
  });
  const prs = sortedPrs.slice(0, MAX_VISIBLE_PRS).map((pr) => buildPrItem(state, pr));
  const { users, dollarsPerSec } = state.product;
  const cap = derived.serverCapacity;
  const bugs = state.prod.latentBugs.length;
  const hasIncident = state.events.activeEvent?.kind === "incident";
  const isEarning = dollarsPerSec > 0;
  return {
    prs,
    totalPrs: sortedPrs.length,
    extraPrs: Math.max(0, sortedPrs.length - prs.length),
    usersText: `${fmtCompact(users)} / ${fmtCompact(cap)}`,
    capacityRatio: cap > 0 ? Math.min(1, Math.max(0, users / cap)) : 0,
    capacityTone: capacityTone(users, cap),
    bugsText: `${String(bugs)} ${bugs === 1 ? "latent bug" : "latent bugs"}`,
    bugsTone: bugsTone(bugs, hasIncident),
    hasIncident,
    arrPerMinText: isEarning ? `+$${fmtCompact(dollarsPerSec * SECONDS_PER_MINUTE)}/min` : "$0/min",
    isEarning,
    modelName: modelDisplayName(state.model.activeModelId),
    promptCostText: `${String(derived.promptTokenCost)} ◆`,
    swarmLanesText: state.swarmLaneCount >= 2 ? `×${String(state.swarmLaneCount)}` : "",
    flow: flowMugModel(state.flow),
  };
}

function buildPrRow(item: OpsPrItem, dispatch: Dispatch): HTMLLIElement {
  const li = el("li", "ops-pr");
  li.dataset["tone"] = item.tone;
  const top = el("div", "ops-pr-top");
  top.append(el("span", "ops-pr-id", item.label), el("span", "ops-pr-title", item.title));
  const pips = el("span", "ops-pips");
  pips.setAttribute("aria-hidden", "true");
  for (let i = 0; i < PR_STEPS; i += 1) pips.append(el("i", i <= item.step ? "on" : ""));
  const meta = el("div", "ops-pr-meta");
  meta.append(pips, el("span", "ops-pr-status", item.status));
  const body = el("div", "ops-pr-info");
  body.append(top, meta);
  li.append(body);
  if (item.action !== null) {
    const cmd = item.action.command;
    const cls = item.tone === "bounced" ? "btn btn-sm btn-danger" : "btn btn-sm btn-primary";
    const actBtn = button(`${cls} ops-pr-act`, item.action.label);
    actBtn.dataset["prId"] = item.id;
    actBtn.setAttribute("aria-label", `${item.action.label} ${item.label}: ${item.title}`);
    actBtn.addEventListener("click", () => {
      dispatch(cmd);
    });
    li.append(actBtn);
  }
  return li;
}
function opsHead(title: string, trailing: HTMLElement): HTMLDivElement {
  const head = el("div", "ops-head");
  head.append(el("h2", "ops-title", title), trailing);
  return head;
}
function buildPrSec() {
  const section = el("div", "ops-sec ops-prs");
  const count = el("span", "ops-pill num");
  const list = el("ul", "ops-pr-list");
  const empty = el("p", "ops-empty", "No PRs in flight");
  section.append(opsHead("Shipping / CI", count), list, empty);
  return { section, count, list, empty };
}
function buildProdSec() {
  const section = el("div", "ops-sec ops-prod");
  const rate = el("span", "ops-rate num");
  const capRow = el("div", "ops-row");
  const usersVal = el("span", "ops-val num");
  const capMeter = el("span", "meter ops-cap-meter");
  capMeter.setAttribute("aria-hidden", "true");
  capRow.append(el("span", "ops-lbl", "Users"), usersVal, capMeter);
  const bugRow = el("div", "ops-row ops-bugs");
  const bugText = el("span", "ops-val");
  const incChip = el("span", "chip chip-danger", "Incident");
  incChip.hidden = true;
  bugRow.append(icon("bug", "icon-sm"), bugText, incChip);
  section.append(opsHead("Prod Health", rate), capRow, bugRow);
  return { section, rate, capRow, usersVal, capMeter, bugRow, bugText, incChip };
}
function buildAiSec() {
  const section = el("div", "ops-sec ops-ai");
  const modelWrap = el("div", "ops-model");
  const modelName = el("span", "ops-model-name");
  const modelMeta = el("span", "ops-model-meta num");
  modelWrap.append(icon("quill", "icon-sm"), modelName, modelMeta);
  const mug = button("flow-mug ops-mug");
  const ring = el("span", "ring");
  ring.setAttribute("aria-hidden", "true");
  ring.append(icon("mug"));
  const mugText = el("span", "mug-text");
  mugText.setAttribute("aria-hidden", "true");
  mug.append(ring, mugText);
  section.append(modelWrap, mug);
  return { section, modelName, modelMeta, mug, mugText };
}

function applyProdAndAi(
  prod: ReturnType<typeof buildProdSec>,
  ai: ReturnType<typeof buildAiSec>,
  m: DesktopOpsModel,
): void {
  writeText(prod.rate, m.arrPerMinText);
  writeClass(prod.rate, "is-zero", !m.isEarning);
  writeText(prod.usersVal, m.usersText);
  writeStyle(prod.capMeter, "--p", m.capacityRatio.toFixed(3));
  writeAttr(prod.capRow, "data-warn", m.capacityTone === "ok" ? null : m.capacityTone);
  writeText(prod.bugText, m.bugsText);
  writeAttr(prod.bugRow, "data-tone", m.bugsTone === "ok" ? null : m.bugsTone);
  writeHidden(prod.incChip, !m.hasIncident);
  writeText(ai.modelName, m.modelName);
  const meta = m.swarmLanesText ? `${m.promptCostText} · ${m.swarmLanesText}` : m.promptCostText;
  writeText(ai.modelMeta, meta);
  writeStyle(ai.mug, "--fill", m.flow.fill);
  writeClass(ai.mug, "is-ready", m.flow.isReady);
  writeClass(ai.mug, "is-active", m.flow.isActive);
  writeAttr(ai.mug, "aria-label", m.flow.label);
  writeAttr(ai.mug, "aria-disabled", m.flow.isReady ? null : "true");
  writeText(ai.mugText, m.flow.isReady ? "Flow ready" : m.flow.text);
}

function replacePrRows(
  list: HTMLUListElement,
  prs: readonly OpsPrItem[],
  dispatch: Dispatch,
): void {
  const active = document.activeElement;
  const focusedPr =
    active instanceof HTMLElement && list.contains(active) ? active.dataset["prId"] : null;
  list.replaceChildren(...prs.map((item) => buildPrRow(item, dispatch)));
  if (focusedPr) list.querySelector<HTMLButtonElement>(`[data-pr-id="${focusedPr}"]`)?.focus();
}
/** Creates the desktop left-rail Ops card view; guarded DOM writes ensure 0 idle mutations. */
export function createDesktopOpsView(ctx: RenderContext): RenderView {
  const element = el("section", "ops-card");
  element.setAttribute("aria-label", "Shipping, production health, and AI status");
  const [pr, prod, ai] = [buildPrSec(), buildProdSec(), buildAiSec()];
  element.append(pr.section, prod.section, ai.section);
  let lastPrSig = "";
  let flowReady = false;
  ai.mug.addEventListener("click", () => {
    if (flowReady) ctx.dispatch({ type: "TriggerFlowState" });
  });
  return {
    element,
    update(state) {
      const m = buildDesktopOpsModel(state);
      const more = m.extraPrs > 0 ? ` (+${String(m.extraPrs)})` : "";
      writeText(pr.count, m.totalPrs === 0 ? "Idle" : `${String(m.totalPrs)} in flight${more}`);
      writeHidden(pr.empty, m.prs.length > 0);
      writeHidden(pr.list, m.prs.length === 0);
      const sig = m.prs
        .map((p) => `${p.id}:${p.tone}:${String(p.step)}:${p.status}:${p.action?.label ?? ""}`)
        .join("|");
      if (sig !== lastPrSig) {
        lastPrSig = sig;
        replacePrRows(pr.list, m.prs, ctx.dispatch);
      }
      flowReady = m.flow.isReady;
      applyProdAndAi(prod, ai, m);
    },
    destroy() {
      element.remove();
    },
  };
}
