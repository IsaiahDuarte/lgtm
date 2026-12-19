/**
 * Single-row ~52px 3-zone header (phone and desktop):
 * Left: desktop-only (`>= 60rem`) brand lockup + `$` + `$/min` ·
 * Center: clean Career progress bar (`.hdr-goal`, opens inline Career view/tab) ·
 * Right: desktop-only server-capacity alert (`> 40rem`) + `⚙` Settings.
 * Mobile stays strictly 3 calm zones: Cash + `$/min`, Career goal, `⚙` Settings.
 */
import type { CareerLevel } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import { getDerivedStats } from "../core/selectors/selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import { formatNumber, formatRatePerMin } from "./format";
import { CAREER_LABELS } from "./labels";
import { careerProgress, userCapacityTone, versionLabel } from "./version-model";
import type { UiView } from "./view";

export interface HeaderCallbacks {
  readonly onOpenSettings: (opener: HTMLElement) => void;
  readonly onOpenCareer: (opener: HTMLElement) => void;
  readonly hasUnreadTrophies?: (state: GameState) => boolean;
}

export interface HeaderView extends UiView {
  setCareerExpanded(expanded: boolean): void;
  setUtilityOpen(utility: "settings", open: boolean): void;
}

const PERCENT = 100;
const SHORT_CAREER: Readonly<Record<CareerLevel, string>> = {
  junior: "Jr",
  mid: "Mid",
  senior: "Sr",
};
const SHORT_TARGETS: Readonly<Record<string, string>> = {
  "→ Mid": "→Mid",
  "→ Senior": "→Sr",
  "→ Finale": "→Fin",
};

function buildBrand(): HTMLElement {
  const brand = el("h1", "hdr-brand");
  brand.append(icon("lgtm-mark", "hdr-mark brand-mark"), el("span", "hdr-word", "LGTM"));
  return brand;
}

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
  goal.setAttribute("aria-controls", "pane-career");
  goal.setAttribute("aria-expanded", "false");
  const face = el("span", "hdr-goal-face");
  const glyph = el("span", "hdr-goal-glyph");
  const glyphIcon = icon("trophy", "icon-xs");
  const dot = el("span", "hdr-goal-dot badge badge-accent badge-dot");
  dot.hidden = true;
  dot.setAttribute("aria-hidden", "true");
  glyph.append(glyphIcon, dot);
  const label = el("span", "hdr-goal-lbl");
  label.setAttribute("aria-hidden", "true");
  const labelFull = el("span", "hdr-goal-full");
  const labelShort = el("span", "hdr-goal-short");
  label.append(labelFull, labelShort);
  const meter = el("span", "meter meter-accent hdr-goal-meter");
  meter.setAttribute("aria-hidden", "true");
  const stack = el("span", "hdr-goal-stack");
  stack.append(label);
  face.append(glyph, stack, meter);
  goal.append(face);
  goal.addEventListener("click", () => {
    onOpen(goal);
  });
  return { goal, glyphIcon, label, labelFull, labelShort, meter, dot };
}

function buildUsers() {
  const users = el("span", "hdr-users");
  users.setAttribute("role", "img");
  users.hidden = true;
  const ico = icon("users", "icon-xs hdr-users-ico");
  const countFull = el("span", "hdr-users-full num");
  countFull.setAttribute("aria-hidden", "true");
  const countShort = el("span", "hdr-users-short num");
  countShort.setAttribute("aria-hidden", "true");
  users.append(ico, countFull, countShort);
  return { users, countFull, countShort };
}

function buildIconAction(
  className: string,
  iconId: string,
  label: string,
  shortcut: string,
  onClick: (opener: HTMLElement) => void,
): HTMLButtonElement {
  const btn = button(`icon-btn ${className}`);
  btn.setAttribute("aria-label", label);
  btn.setAttribute("aria-keyshortcuts", shortcut);
  btn.title = `${label} (${shortcut})`;
  btn.append(icon(iconId));
  btn.addEventListener("click", () => {
    onClick(btn);
  });
  return btn;
}

type HeaderNodes = ReturnType<typeof buildBalance> &
  ReturnType<typeof buildGoal> &
  ReturnType<typeof buildUsers> & {
    readonly header: HTMLElement;
    readonly settingsBtn: HTMLButtonElement;
  };

function updateBalance(nodes: HeaderNodes, state: GameState): void {
  const amountText = formatNumber(state.currencies.dollars);
  const earning = state.product.dollarsPerSec > 0;
  const rateText = earning ? formatRatePerMin(state.product.dollarsPerSec) : "ship to earn";
  writeText(nodes.amount, amountText);
  writeText(nodes.rate, rateText);
  writeClass(nodes.rate, "is-zero", !earning);
  const income = earning ? `, earning ${rateText}` : ", ship a PR to earn per minute";
  writeAttr(nodes.amountWrap, "aria-label", `Budget $${amountText}${income}`);
}

/** `Junior → Mid · 62%` (or `∞ Endless` / the ready label) for the goal bar. */
export function goalText(state: GameState): string {
  if (state.ending !== null) return "∞ Endless";
  const progress = careerProgress(state);
  if (progress.isReady) return progress.shortLabel;
  const pct = Math.round(progress.ratio * PERCENT);
  return `${CAREER_LABELS[state.clock.careerLevel]} ${progress.shortLabel} · ${String(pct)}%`;
}

/** Compact goal label (`Mid→Sr 15%`, `∞ Endless`) for narrow headers (`<= 26rem`). */
export function shortGoalText(state: GameState): string {
  if (state.ending !== null) return "∞ Endless";
  const progress = careerProgress(state);
  if (progress.isReady) return progress.shortLabel;
  const pct = Math.round(progress.ratio * PERCENT);
  const target = SHORT_TARGETS[progress.shortLabel] ?? progress.shortLabel;
  return `${SHORT_CAREER[state.clock.careerLevel]}${target} ${String(pct)}%`;
}

/** Compact over-cap indicator (`⚠ 19×`) or utilization percent for narrow headers. */
export function compactUsersText(users: number, serverCap: number, tone: "warn" | "over"): string {
  if (serverCap <= 0) return "";
  const ratio = users / serverCap;
  if (tone === "over") {
    if (ratio >= 1000) return `⚠ ${formatNumber(ratio)}×`;
    const mult = ratio >= 2 ? String(Math.round(ratio)) : ratio.toFixed(1);
    return `⚠ ${mult}×`;
  }
  return `${String(Math.round(ratio * PERCENT))}%`;
}

function updateGoal(nodes: HeaderNodes, state: GameState, unread: boolean): void {
  const progress = careerProgress(state);
  const isEndless = state.ending !== null;
  const isReady = progress.isReady && !isEndless;
  const label = versionLabel(state);
  const pct = Math.round(progress.ratio * PERCENT);
  const expanded = nodes.goal.getAttribute("aria-expanded") === "true";
  const use = nodes.glyphIcon.querySelector("use");
  if (use) writeAttr(use, "href", isReady ? "#i-crown" : "#i-trophy");
  writeText(nodes.labelFull, goalText(state));
  writeText(nodes.labelShort, shortGoalText(state));
  writeStyle(nodes.meter, "--p", progress.ratio.toFixed(3));
  writeClass(nodes.goal, "is-ready", isReady);
  writeClass(nodes.goal, "is-endless", isEndless);
  writeHidden(nodes.dot, !unread || expanded);
  writeAttr(nodes.goal, "title", `${label.company} ${label.version} · ${progress.detail}`);
  const suffix = unread ? ", new badges" : "";
  const spoken = progress.isReady
    ? `Career: ${progress.shortLabel}${suffix}`
    : `Career: ${progress.shortLabel}, ${String(pct)}%${suffix}`;
  writeAttr(nodes.goal, "aria-label", spoken);
}

function updateUsers(nodes: HeaderNodes, state: GameState): void {
  const serverCap = getDerivedStats(state).serverCapacity;
  const tone = userCapacityTone(state.product.users, serverCap);
  const alert = tone !== "ok";
  writeAttr(nodes.header, "data-alert", alert ? "true" : null);
  writeHidden(nodes.users, !alert);
  if (!alert) return;
  const text = `${formatNumber(state.product.users)} / ${formatNumber(serverCap)}`;
  writeText(nodes.countFull, text);
  writeText(nodes.countShort, compactUsersText(state.product.users, serverCap, tone));
  writeAttr(nodes.users, "data-warn", tone);
  writeAttr(nodes.users, "aria-label", `${text} users: server near capacity`);
}

function restartPulse(node: HTMLElement, className: string): void {
  writeClass(node, className, false);
  node.getBoundingClientRect();
  writeClass(node, className, true);
}

function buildHeaderNodes(
  callbacks: HeaderCallbacks,
  onOpenCareer: (opener: HTMLElement) => void,
): HeaderNodes {
  const header = el("header", "hdr");
  const settingsBtn = buildIconAction(
    "hdr-settings",
    "settings",
    "Settings",
    ",",
    callbacks.onOpenSettings,
  );
  const nodes: HeaderNodes = {
    header,
    ...buildBalance(),
    ...buildGoal(onOpenCareer),
    ...buildUsers(),
    settingsBtn,
  };
  const inner = el("div", "hdr-inner");
  inner.append(buildBrand(), nodes.bal, nodes.goal, nodes.users, settingsBtn);
  header.append(inner);
  return nodes;
}

/** Creates the minimalist 3-zone header with Cash, Career goal bar, and `⚙` Settings. */
export function createHeaderView(callbacks: HeaderCallbacks): HeaderView {
  let seenAchievements = -1;
  let localUnread = false;
  let lastUnread = false;
  const nodes = buildHeaderNodes(callbacks, (opener) => {
    localUnread = false;
    callbacks.onOpenCareer(opener);
  });
  const utilityButtons: Readonly<Record<"settings", HTMLButtonElement>> = {
    settings: nodes.settingsBtn,
  };
  return {
    element: nodes.header,
    setCareerExpanded: (expanded) => {
      writeAttr(nodes.goal, "aria-expanded", String(expanded));
      writeHidden(nodes.dot, !lastUnread || expanded);
    },
    setUtilityOpen: (utility, open) => {
      writeClass(utilityButtons[utility], "is-open", open);
    },
    update(state: GameState, events: readonly DomainEvent[]) {
      updateBalance(nodes, state);
      updateUsers(nodes, state);
      if (events.some((event) => event.type === "HunkAccepted" && event.bountyDollars > 0)) {
        restartPulse(nodes.amountWrap, "is-bump");
      }
      if (seenAchievements >= 0 && state.achievements.length > seenAchievements) localUnread = true;
      seenAchievements = state.achievements.length;
      lastUnread = callbacks.hasUnreadTrophies ? callbacks.hasUnreadTrophies(state) : localUnread;
      updateGoal(nodes, state, lastUnread);
    },
    destroy: () => {
      nodes.header.remove();
    },
  };
}
