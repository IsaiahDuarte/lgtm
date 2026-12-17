import type { UpgradeCategory } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { DerivedStatsSnapshot } from "../core/selectors/selectors";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { isCategoryRevealed } from "./disclosure";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import { formatNumber, formatRatePerMin } from "./format";
import { CAREER_LABELS } from "./labels";
import {
  careerProgress,
  formatTokenRefill,
  tokenTone,
  userCapacityTone,
  versionLabel,
} from "./version-model";
import type { UiView } from "./view";

const TOKEN_SPEND_EPSILON = 0.01;

/** Callbacks the header raises; optional callbacks keep composition root wiring backwards-compatible. */
export interface HeaderCallbacks {
  readonly onOpenSettings: () => void;
  readonly onOpenTrophies: (opener: HTMLElement) => void;
  readonly onOpenHelp?: (opener: HTMLElement) => void;
  readonly onOpenUpgradeCategory?: (category: UpgradeCategory) => void;
  readonly hasUnreadTrophies?: (state: GameState) => boolean;
}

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

function currencyPill(
  className: string,
  suffix: string,
  leadingIcon: string | null,
  onClick: () => void,
) {
  const pill = button(`hdr-pill ${className}`);
  pill.hidden = true;
  if (leadingIcon !== null) pill.append(icon(leadingIcon, "icon-sm"));
  const value = el("span", "num");
  pill.append(value, el("span", "hdr-pill-unit", suffix));
  pill.addEventListener("click", onClick);
  return { pill, value };
}

function buildUtils(callbacks: HeaderCallbacks, onTrophyClicked: () => void) {
  const utils = el("div", "hdr-utils");
  const trophies = dialogButton("Career and Trophies", "trophy", (opener) => {
    onTrophyClicked();
    callbacks.onOpenTrophies(opener);
  });
  const trophyDot = el("span", "hdr-dot");
  trophyDot.setAttribute("aria-hidden", "true");
  trophyDot.hidden = true;
  trophies.append(trophyDot);
  const help = dialogButton("How to play", "help", (opener) => {
    callbacks.onOpenHelp?.(opener);
  });
  const settings = dialogButton("Settings", "settings", callbacks.onOpenSettings);
  utils.append(trophies, help, settings);
  return { utils, trophies, trophyDot };
}

const setHidden = (...nodes: HTMLElement[]): void => {
  for (const n of nodes) n.setAttribute("aria-hidden", "true");
};

function buildRow1(callbacks: HeaderCallbacks, onTrophyClicked: () => void) {
  const row = el("div", "hdr-row1");
  const brand = el("span", "hdr-brand", "LGTM");
  const balanceGroup = el("div", "bal");
  const amountWrap = el("span", "bal-amount");
  amountWrap.setAttribute("role", "img");
  const amountInner = el("span");
  const amount = el("span");
  amountInner.append(el("span", "cur", "$"), amount);
  amountWrap.append(amountInner);
  setHidden(brand, amountInner);
  const rate = el("span", "bal-rate");
  const xpPill = currencyPill("hdr-pill-xp", "XP", null, () => {
    callbacks.onOpenUpgradeCategory?.("skills");
  });
  const lessonsPill = currencyPill("hdr-pill-lessons", "L", "book", () => {
    callbacks.onOpenUpgradeCategory?.("practices");
  });
  balanceGroup.append(amountWrap, rate, xpPill.pill, lessonsPill.pill);
  const { utils, trophies, trophyDot } = buildUtils(callbacks, onTrophyClicked);
  row.append(brand, balanceGroup, utils);
  return { row, nodes: { amountWrap, amount, rate, xpPill, lessonsPill, trophies, trophyDot } };
}

function buildRow2() {
  const row = el("div", "hdr-row2");
  const act = el("span", "act");
  act.setAttribute("role", "img");
  const version = el("b", "hdr-version");
  const rolePill = el("span", "role-pill");
  const promo = el("span", "hdr-promo");
  const promoMeter = el("span", "meter meter-accent");
  const promoLabel = el("span", "hdr-promo-lbl");
  promo.append(promoMeter, promoLabel);
  act.append(version, rolePill, promo);
  const users = el("span", "users");
  users.setAttribute("role", "img");
  const usersCount = el("span", "num");
  const usersLbl = el("span", "users-lbl", "users");
  users.append(usersCount, usersLbl);
  const tokens = el("span", "tokens");
  tokens.setAttribute("role", "img");
  const tokenMeter = el("span", "meter meter-tokens");
  const tokenCount = el("span", "num");
  const tokenRate = el("span", "tok-rate num");
  setHidden(version, rolePill, promo, usersCount, usersLbl, tokenMeter);
  tokens.append(icon("token", "icon-sm"), tokenCount, tokenRate, tokenMeter);
  row.append(act, users, tokens);
  const nodes = {
    act,
    version,
    rolePill,
    promo,
    promoMeter,
    promoLabel,
    users,
    usersCount,
    tokens,
    tokenMeter,
    tokenCount,
    tokenRate,
  };
  return { row, nodes };
}

type HeaderNodes = ReturnType<typeof buildRow1>["nodes"] & ReturnType<typeof buildRow2>["nodes"];

function updateCurrencies(nodes: HeaderNodes, state: GameState): void {
  const amountText = formatNumber(state.currencies.dollars);
  const earning = state.product.dollarsPerSec > 0;
  const rateText = earning ? formatRatePerMin(state.product.dollarsPerSec) : "$0/min";
  writeText(nodes.amount, amountText);
  writeText(nodes.rate, rateText);
  writeClass(nodes.rate, "is-zero", !earning);
  writeAttr(nodes.rate, "title", earning ? `Earning ${rateText}` : "Ship PRs to earn $/min");
  const income = earning ? `, earning ${rateText}` : ", ship a PR to earn per minute";
  writeAttr(nodes.amountWrap, "aria-label", `Budget $${amountText}${income}`);

  const xpText = formatNumber(state.currencies.xp);
  writeHidden(nodes.xpPill.pill, !isCategoryRevealed(state, "skills"));
  writeText(nodes.xpPill.value, xpText);
  writeAttr(nodes.xpPill.pill, "aria-label", `${xpText} XP — open Skills upgrades`);

  const lessonsText = formatNumber(state.currencies.lessons);
  writeHidden(nodes.lessonsPill.pill, !isCategoryRevealed(state, "practices"));
  writeText(nodes.lessonsPill.value, lessonsText);
  writeAttr(
    nodes.lessonsPill.pill,
    "aria-label",
    `${lessonsText} Lessons — open Practices upgrades`,
  );
}

function restartPulse(node: HTMLElement, className: string): void {
  writeClass(node, className, false);
  node.getBoundingClientRect();
  writeClass(node, className, true);
}

function updateIdentityAndUsers(nodes: HeaderNodes, state: GameState, serverCap: number): void {
  const label = versionLabel(state);
  const career = CAREER_LABELS[state.clock.careerLevel];
  const progress = careerProgress(state);
  writeText(nodes.version, `${label.company} ${label.version}`);
  writeText(nodes.rolePill, career);
  writeAttr(nodes.act, "title", `${label.act} · ${career} · ${progress.detail}`);
  writeAttr(nodes.act, "aria-label", `${label.ariaLabel}. ${career} engineer. ${progress.detail}`);
  writeStyle(nodes.promoMeter, "--p", progress.ratio.toFixed(3));
  writeText(nodes.promoLabel, progress.shortLabel);
  writeClass(nodes.promo, "is-ready", progress.isReady);

  const userCount = state.product.users;
  const u = formatNumber(userCount);
  const c = formatNumber(serverCap);
  const capTone = userCapacityTone(userCount, serverCap);
  writeHidden(nodes.users, userCount <= 0);
  writeText(nodes.usersCount, capTone !== "ok" ? `${u} / ${c}` : u);
  writeAttr(nodes.users, "data-warn", capTone === "ok" ? null : capTone);
  const capTitle = `${u} / ${c} users (server capacity)`;
  writeAttr(nodes.users, "title", capTitle);
  writeAttr(nodes.users, "aria-label", capTitle);
}

function updateTokens(
  nodes: HeaderNodes,
  state: GameState,
  derived: DerivedStatsSnapshot,
  didSpend: boolean,
): void {
  const { tokens, tokenCap } = state.currencies;
  const fill = tokenCap > 0 ? Math.min(1, Math.max(0, tokens / tokenCap)) : 0;
  const tone = tokenTone(tokens, tokenCap, derived.promptTokenCost);
  const refillText = formatTokenRefill(derived.tokenRefillPerSec);
  writeStyle(nodes.tokenMeter, "--p", fill.toFixed(3));
  writeText(nodes.tokenCount, `${formatNumber(tokens)}/${formatNumber(tokenCap)}`);
  writeText(nodes.tokenRate, refillText);
  writeAttr(nodes.tokens, "data-tone", tone === "ok" ? null : tone);
  writeAttr(nodes.tokens, "data-refilling", tokens < tokenCap ? "true" : null);
  writeAttr(
    nodes.tokens,
    "aria-label",
    `Tokens: ${formatNumber(tokens)} of ${formatNumber(tokenCap)}, refilling ${refillText}.`,
  );
  if (didSpend) restartPulse(nodes.tokens, "is-spend");
}

interface HeaderTracker {
  seenAchievements: number;
  localUnreadTrophy: boolean;
  prevTokens: number | null;
  initialized: boolean;
}

function updateTrophyIndicator(
  nodes: HeaderNodes,
  state: GameState,
  events: readonly DomainEvent[],
  tracker: HeaderTracker,
  hasUnread?: (s: GameState) => boolean,
): void {
  const unlocked = events.some((event) => event.type === "AchievementUnlocked");
  if (!tracker.initialized) {
    tracker.initialized = true;
    tracker.seenAchievements = state.achievements.length;
  } else if (unlocked || state.achievements.length > tracker.seenAchievements) {
    tracker.localUnreadTrophy = true;
    tracker.seenAchievements = state.achievements.length;
  }
  const unread = hasUnread ? hasUnread(state) : tracker.localUnreadTrophy;
  writeHidden(nodes.trophyDot, !unread);
  writeAttr(
    nodes.trophies,
    "aria-label",
    unread ? "Career and Trophies, new badge unlocked" : "Career and Trophies",
  );
}

/** Full-width responsive workbench header (52px desktop row / 2 clean phone rows). */
export function createHeaderView(callbacks: HeaderCallbacks): UiView {
  const element = el("header", "hdr");
  const tracker: HeaderTracker = {
    seenAchievements: 0,
    localUnreadTrophy: false,
    prevTokens: null,
    initialized: false,
  };
  const row1 = buildRow1(callbacks, () => {
    tracker.localUnreadTrophy = false;
    writeHidden(nodes.trophyDot, true);
    writeAttr(nodes.trophies, "aria-label", "Career and Trophies");
  });
  const row2 = buildRow2();
  const nodes: HeaderNodes = { ...row1.nodes, ...row2.nodes };
  const inner = el("div", "hdr-inner");
  inner.append(row1.row, row2.row);
  element.append(inner);
  return {
    element,
    update(state, events) {
      updateCurrencies(nodes, state);
      if (events.some((event) => event.type === "HunkAccepted" && event.bountyDollars > 0)) {
        restartPulse(nodes.amountWrap, "is-bump");
      }
      const derived = getDerivedStats(state);
      updateIdentityAndUsers(nodes, state, derived.serverCapacity);
      const didSpend =
        tracker.prevTokens !== null &&
        state.currencies.tokens < tracker.prevTokens - TOKEN_SPEND_EPSILON;
      tracker.prevTokens = state.currencies.tokens;
      updateTokens(nodes, state, derived, didSpend);
      updateTrophyIndicator(nodes, state, events, tracker, callbacks.hasUnreadTrophies);
    },
    destroy() {
      element.remove();
    },
  };
}
