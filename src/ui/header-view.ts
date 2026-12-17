import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import { formatNumber, formatRatePerMin } from "./format";
import { CAREER_LABELS } from "./labels";
import { trophiesVisible } from "./v1-model";
import type { UiView } from "./view";

/** Callbacks the header raises; the composition root opens the settings dialog. */
export interface HeaderCallbacks {
  readonly onOpenSettings: () => void;
  /** Opens Trophies (ending + achievements); the button appears after the first achievement. */
  readonly onOpenTrophies: (opener: HTMLElement) => void;
}

interface HeaderNodes {
  readonly balanceGroup: HTMLParagraphElement;
  readonly amountWrap: HTMLSpanElement;
  readonly amount: HTMLSpanElement;
  readonly rate: HTMLSpanElement;
  readonly act: HTMLSpanElement;
  readonly users: HTMLSpanElement;
  readonly usersCount: HTMLSpanElement;
  readonly tokens: HTMLSpanElement;
  readonly tokenMeter: HTMLSpanElement;
  readonly tokenCount: HTMLSpanElement;
  readonly trophies: HTMLButtonElement;
}

/** Icon button that opens a dialog (Settings, Trophies); `onOpen` gets the button for focus return. */
function dialogButton(label: string, iconId: string, onOpen: (opener: HTMLElement) => void) {
  const node = button("icon-btn");
  node.setAttribute("aria-label", label);
  node.setAttribute("aria-haspopup", "dialog");
  node.append(icon(iconId));
  node.addEventListener("click", () => {
    onOpen(node);
  });
  return node;
}

function buildRow1(callbacks: HeaderCallbacks): {
  row: HTMLDivElement;
  nodes: Pick<HeaderNodes, "balanceGroup" | "amountWrap" | "amount" | "rate" | "trophies">;
} {
  const row = el("div", "hdr-row1");
  const balanceGroup = el("p", "bal");
  const amountWrap = el("span", "bal-amount");
  const amount = el("span");
  amountWrap.append(el("span", "cur", "$"), amount);
  const rate = el("span", "bal-rate");
  balanceGroup.append(amountWrap, rate);

  const settings = dialogButton("Settings", "settings", callbacks.onOpenSettings);
  const trophies = dialogButton("Trophies", "star", callbacks.onOpenTrophies);
  trophies.hidden = true;
  row.append(balanceGroup, trophies, settings);
  return { row, nodes: { balanceGroup, amountWrap, amount, rate, trophies } };
}

function buildRow2(): {
  row: HTMLDivElement;
  nodes: Pick<HeaderNodes, "act" | "users" | "usersCount" | "tokens" | "tokenMeter" | "tokenCount">;
} {
  const row = el("div", "hdr-row2");
  const act = el("span", "act");
  const users = el("span", "users");
  const usersCount = el("span", "num");
  users.append(usersCount, el("span", "users-lbl", "users"));
  const tokens = el("span", "tokens");
  const tokenMeter = el("span", "meter meter-tokens");
  tokenMeter.setAttribute("aria-hidden", "true");
  const tokenCount = el("span", "num");
  tokens.append(icon("token", "icon-sm"), el("span", "tok-lbl", "Tokens"), tokenMeter, tokenCount);
  row.append(act, users, tokens);
  return { row, nodes: { act, users, usersCount, tokens, tokenMeter, tokenCount } };
}

function updateBalance(nodes: HeaderNodes, state: GameState): void {
  const amountText = formatNumber(state.currencies.dollars);
  const earning = state.product.dollarsPerSec > 0;
  const rateText = formatRatePerMin(state.product.dollarsPerSec);
  writeText(nodes.amount, amountText);
  writeText(nodes.rate, rateText);
  writeHidden(nodes.rate, !earning);
  const income = earning ? `, earning ${rateText}` : ", ship a ticket to start earning";
  writeAttr(nodes.balanceGroup, "aria-label", `Budget $${amountText}${income}`);
}

/** Restarts the one-shot `$` bump whenever a click paid out (CSS keyframes; 0ms under reduced motion). */
function bumpOnPayout(amount: HTMLElement, events: readonly DomainEvent[]): void {
  const paid = events.some((event) => event.type === "HunkAccepted" && event.bountyDollars > 0);
  if (!paid) return;
  writeClass(amount, "is-bump", false);
  amount.getBoundingClientRect();
  writeClass(amount, "is-bump", true);
}

function updateRow2(nodes: HeaderNodes, state: GameState): void {
  const { act, careerLevel } = state.clock;
  writeText(nodes.act, `Act ${String(act)} · ${CAREER_LABELS[careerLevel]}`);

  const userCount = state.product.users;
  writeHidden(nodes.users, userCount <= 0);
  writeText(nodes.usersCount, formatNumber(userCount));
  writeAttr(nodes.users, "aria-label", `${formatNumber(userCount)} users`);

  const { tokens, tokenCap } = state.currencies;
  const fill = tokenCap > 0 ? Math.min(1, Math.max(0, tokens / tokenCap)) : 0;
  writeStyle(nodes.tokenMeter, "--p", fill.toFixed(3));
  writeText(nodes.tokenCount, formatNumber(tokens));
  writeAttr(
    nodes.tokens,
    "aria-label",
    `Tokens: ${formatNumber(tokens)} of ${formatNumber(tokenCap)}. Each prompt spends tokens; they refill over time.`,
  );
}

/**
 * Calm two-row header: row 1 = budget (+ income rate once you earn) + Settings; row 2 = Act · Level,
 * users (once you have any) and the Tokens meter that prompts spend. Squawk lives in its own tab/pane,
 * so the header carries no duplicate button. `container: hdr` keeps it legible at 360px / large text.
 */
export function createHeaderView(callbacks: HeaderCallbacks): UiView {
  const element = el("header", "hdr");
  const row1 = buildRow1(callbacks);
  const row2 = buildRow2();
  const nodes: HeaderNodes = { ...row1.nodes, ...row2.nodes };
  element.append(row1.row, row2.row);

  return {
    element,
    update(state, events) {
      updateBalance(nodes, state);
      bumpOnPayout(nodes.amountWrap, events);
      updateRow2(nodes, state);
      writeHidden(nodes.trophies, !trophiesVisible(state));
    },
    destroy() {
      element.remove();
    },
  };
}
