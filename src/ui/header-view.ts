import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { dayHour, formatBadge, formatDayClock, formatNumber, formatRatePerMin } from "./format";
import { CAREER_LABELS } from "./labels";
import type { UiView } from "./view";

const DAYLIGHT_START_HOUR = 6;
const DAYLIGHT_END_HOUR = 18;

/** Callbacks the header raises; the composition root opens the Squawk sheet / settings dialog. */
export interface HeaderCallbacks {
  readonly onOpenSquawk: () => void;
  readonly onOpenSettings: () => void;
}

interface HeaderNodes {
  readonly balanceGroup: HTMLParagraphElement;
  readonly amount: HTMLSpanElement;
  readonly rate: HTMLSpanElement;
  readonly squawk: HTMLButtonElement;
  readonly squawkBadge: HTMLSpanElement;
  readonly act: HTMLSpanElement;
  readonly tokens: HTMLSpanElement;
  readonly tokenMeter: HTMLSpanElement;
  readonly tokenCount: HTMLSpanElement;
  readonly clock: HTMLSpanElement;
  readonly clockIconUse: SVGUseElement | null;
  readonly clockText: HTMLSpanElement;
}

/** Sums unread messages across every Squawk channel (badge + sr-only label). */
export function totalUnread(state: GameState): number {
  let total = 0;
  for (const channel of Object.values(state.squawk.channels)) total += channel.unreadCount;
  return total;
}

function buildRow1(callbacks: HeaderCallbacks): {
  row: HTMLDivElement;
  nodes: Pick<HeaderNodes, "balanceGroup" | "amount" | "rate" | "squawk" | "squawkBadge">;
} {
  const row = el("div", "hdr-row1");
  const balanceGroup = el("p", "bal");
  const amountWrap = el("span", "bal-amount");
  const amount = el("span");
  amountWrap.append(el("span", "cur", "$"), amount);
  const rate = el("span", "bal-rate");
  balanceGroup.append(amountWrap, rate);

  const squawk = button("icon-btn");
  const squawkBadge = el("span", "badge badge-accent");
  squawkBadge.setAttribute("aria-hidden", "true");
  squawk.append(icon("squawk"), squawkBadge);
  squawk.addEventListener("click", callbacks.onOpenSquawk);

  const settings = button("icon-btn");
  settings.setAttribute("aria-label", "Settings");
  settings.setAttribute("aria-haspopup", "dialog");
  settings.append(icon("settings"));
  settings.addEventListener("click", callbacks.onOpenSettings);

  row.append(balanceGroup, squawk, settings);
  return { row, nodes: { balanceGroup, amount, rate, squawk, squawkBadge } };
}

function buildRow2(): {
  row: HTMLDivElement;
  nodes: Pick<
    HeaderNodes,
    "act" | "tokens" | "tokenMeter" | "tokenCount" | "clock" | "clockIconUse" | "clockText"
  >;
} {
  const row = el("div", "hdr-row2");
  const act = el("span", "act");
  const tokens = el("span", "tokens");
  const tokenMeter = el("span", "meter meter-tokens");
  tokenMeter.setAttribute("aria-hidden", "true");
  const tokenCount = el("span", "num");
  tokens.append(icon("token", "icon-sm"), el("span", "tok-lbl", "Tokens"), tokenMeter, tokenCount);
  const clock = el("span", "clock");
  const clockIcon = icon("sun", "icon-sm");
  const clockText = el("span");
  clock.append(clockIcon, clockText);
  row.append(act, tokens, clock);
  const clockIconUse = clockIcon.querySelector("use");
  return { row, nodes: { act, tokens, tokenMeter, tokenCount, clock, clockIconUse, clockText } };
}

function updateBalance(nodes: HeaderNodes, state: GameState): void {
  const amountText = formatNumber(state.currencies.dollars);
  const rateText = formatRatePerMin(state.product.dollarsPerSec);
  writeText(nodes.amount, amountText);
  writeText(nodes.rate, rateText);
  writeAttr(nodes.balanceGroup, "aria-label", `Budget $${amountText}, earning ${rateText}`);
}

function updateSquawk(nodes: HeaderNodes, state: GameState): void {
  const unread = totalUnread(state);
  const badge = formatBadge(unread);
  writeText(nodes.squawkBadge, badge);
  writeHidden(nodes.squawkBadge, badge === "");
  writeAttr(nodes.squawk, "aria-label", unread > 0 ? `Squawk, ${badge} unread` : "Squawk");
}

function updateRow2(nodes: HeaderNodes, state: GameState): void {
  const { act, careerLevel, dayTimeSec } = state.clock;
  writeText(nodes.act, `Act ${String(act)} · ${CAREER_LABELS[careerLevel]}`);

  const { tokens, tokenCap } = state.currencies;
  const fill = tokenCap > 0 ? Math.min(1, Math.max(0, tokens / tokenCap)) : 0;
  writeStyle(nodes.tokenMeter, "--p", fill.toFixed(3));
  writeText(nodes.tokenCount, formatNumber(tokens));
  writeAttr(
    nodes.tokens,
    "aria-label",
    `Tokens: ${formatNumber(tokens)} of ${formatNumber(tokenCap)}`,
  );

  const clockText = formatDayClock(dayTimeSec);
  const hour = dayHour(dayTimeSec);
  const isDaylight = hour >= DAYLIGHT_START_HOUR && hour < DAYLIGHT_END_HOUR;
  writeText(nodes.clockText, clockText);
  writeAttr(nodes.clock, "aria-label", `In-game time ${clockText}`);
  if (nodes.clockIconUse) writeAttr(nodes.clockIconUse, "href", isDaylight ? "#i-sun" : "#i-moon");
}

/**
 * Two-row header (spec-v1.md §9): row 1 = $ + income rate + Squawk (unread badge) + Settings;
 * row 2 = Act · Level, Tokens meter, day clock. `container: hdr` keeps it legible at 360px / large text.
 */
export function createHeaderView(callbacks: HeaderCallbacks): UiView {
  const element = el("header", "hdr");
  const row1 = buildRow1(callbacks);
  const row2 = buildRow2();
  const nodes: HeaderNodes = { ...row1.nodes, ...row2.nodes };
  element.append(row1.row, row2.row);

  return {
    element,
    update(state) {
      updateBalance(nodes, state);
      updateSquawk(nodes, state);
      updateRow2(nodes, state);
    },
    destroy() {
      element.remove();
    },
  };
}
