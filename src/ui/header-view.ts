/**
 * Single-row ~52px header (phone and desktop): big `$` + `$/min`, the career goal bar
 * (`Junior → Mid · 62%`, tap for Career), an optional server-capacity alert, and the ⚙ menu
 * (Settings · Career & Trophies · How to play). XP, Lessons and tokens live elsewhere
 * (upgrade tabs and the dock fuel gauge) so the header never shows more than 3 metrics.
 */
import type { UpgradeCategory } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import { formatNumber, formatRatePerMin } from "./format";
import { createHeaderMenu } from "./header-menu";
import { CAREER_LABELS } from "./labels";
import { careerProgress, userCapacityTone, versionLabel } from "./version-model";
import type { UiView } from "./view";

/** Callbacks the header raises; optional callbacks keep composition root wiring backwards-compatible. */
export interface HeaderCallbacks {
  readonly onOpenSettings: () => void;
  readonly onOpenTrophies: (opener: HTMLElement) => void;
  readonly onOpenHelp?: (opener: HTMLElement) => void;
  readonly onOpenUpgradeCategory?: (category: UpgradeCategory) => void;
  readonly hasUnreadTrophies?: (state: GameState) => boolean;
}

const TROPHY_ITEM = 1;
const PERCENT = 100;

function buildBalance() {
  const bal = el("div", "bal");
  const amountWrap = el("span", "bal-amount");
  amountWrap.setAttribute("role", "img");
  const amountInner = el("span");
  amountInner.setAttribute("aria-hidden", "true");
  const amount = el("span");
  amountInner.append(el("span", "cur", "$"), amount);
  amountWrap.append(amountInner);
  const rate = el("span", "bal-rate");
  bal.append(amountWrap, rate);
  return { bal, amountWrap, amount, rate };
}

function buildGoal(onOpen: (opener: HTMLElement) => void) {
  const goal = button("hdr-goal");
  goal.setAttribute("aria-haspopup", "dialog");
  const label = el("span", "hdr-goal-lbl");
  const meter = el("span", "meter meter-accent hdr-goal-meter");
  label.setAttribute("aria-hidden", "true");
  meter.setAttribute("aria-hidden", "true");
  goal.append(label, meter);
  goal.addEventListener("click", () => {
    onOpen(goal);
  });
  return { goal, label, meter };
}

function buildUsers() {
  const users = el("span", "hdr-users");
  users.setAttribute("role", "img");
  users.hidden = true;
  const count = el("span", "num");
  count.setAttribute("aria-hidden", "true");
  users.append(count);
  return { users, count };
}

type HeaderNodes = ReturnType<typeof buildBalance> &
  ReturnType<typeof buildGoal> &
  ReturnType<typeof buildUsers>;

function updateBalance(nodes: HeaderNodes, state: GameState): void {
  const amountText = formatNumber(state.currencies.dollars);
  const earning = state.product.dollarsPerSec > 0;
  const rateText = earning ? formatRatePerMin(state.product.dollarsPerSec) : "$0/min";
  writeText(nodes.amount, amountText);
  writeText(nodes.rate, rateText);
  writeClass(nodes.rate, "is-zero", !earning);
  const income = earning ? `, earning ${rateText}` : ", ship a PR to earn per minute";
  writeAttr(nodes.amountWrap, "aria-label", `Budget $${amountText}${income}`);
}

/** `Junior → Mid · 62%` (or the ready label) for the goal bar. */
export function goalText(state: GameState): string {
  const progress = careerProgress(state);
  if (progress.isReady) return progress.shortLabel;
  const pct = Math.round(progress.ratio * PERCENT);
  return `${CAREER_LABELS[state.clock.careerLevel]} ${progress.shortLabel} · ${String(pct)}%`;
}

function updateGoal(nodes: HeaderNodes, state: GameState): void {
  const progress = careerProgress(state);
  const label = versionLabel(state);
  writeText(nodes.label, goalText(state));
  writeStyle(nodes.meter, "--p", progress.ratio.toFixed(3));
  writeClass(nodes.goal, "is-ready", progress.isReady);
  writeAttr(nodes.goal, "title", `${label.company} ${label.version} · ${progress.detail}`);
  writeAttr(nodes.goal, "aria-label", `Career goal: ${progress.detail}. Open Career`);
}

function updateUsers(nodes: HeaderNodes, state: GameState): void {
  const serverCap = getDerivedStats(state).serverCapacity;
  const tone = userCapacityTone(state.product.users, serverCap);
  writeHidden(nodes.users, tone === "ok");
  if (tone === "ok") return;
  const text = `${formatNumber(state.product.users)} / ${formatNumber(serverCap)}`;
  writeText(nodes.count, text);
  writeAttr(nodes.users, "data-warn", tone);
  writeAttr(nodes.users, "aria-label", `${text} users: server near capacity`);
}

function restartPulse(node: HTMLElement, className: string): void {
  writeClass(node, className, false);
  node.getBoundingClientRect();
  writeClass(node, className, true);
}

/** Creates the single-row header. */
export function createHeaderView(callbacks: HeaderCallbacks): UiView {
  const element = el("header", "hdr");
  let seenAchievements = -1;
  let localUnread = false;
  const openTrophies = (opener: HTMLElement): void => {
    localUnread = false;
    menu.setDot(TROPHY_ITEM, false);
    callbacks.onOpenTrophies(opener);
  };
  const menu = createHeaderMenu([
    { label: "Settings", iconId: "settings", onSelect: callbacks.onOpenSettings },
    { label: "Career & Trophies", iconId: "trophy", onSelect: openTrophies },
    { label: "How to play", iconId: "help", onSelect: (o) => callbacks.onOpenHelp?.(o) },
  ]);
  const nodes: HeaderNodes = { ...buildBalance(), ...buildGoal(openTrophies), ...buildUsers() };
  const inner = el("div", "hdr-inner");
  inner.append(icon("lgtm-mark", "hdr-mark"), nodes.bal, nodes.goal, nodes.users, menu.root);
  element.append(inner);
  return {
    element,
    update(state: GameState, events: readonly DomainEvent[]) {
      updateBalance(nodes, state);
      updateGoal(nodes, state);
      updateUsers(nodes, state);
      if (events.some((event) => event.type === "HunkAccepted" && event.bountyDollars > 0)) {
        restartPulse(nodes.amountWrap, "is-bump");
      }
      if (seenAchievements >= 0 && state.achievements.length > seenAchievements) {
        localUnread = true;
      }
      seenAchievements = state.achievements.length;
      const unread = callbacks.hasUnreadTrophies ? callbacks.hasUnreadTrophies(state) : localUnread;
      menu.setDot(TROPHY_ITEM, unread);
    },
    destroy() {
      menu.destroy();
      element.remove();
    },
  };
}
