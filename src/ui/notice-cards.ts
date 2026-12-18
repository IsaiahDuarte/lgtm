/**
 * DOM builders for the single Notification Slot's cards (`div.notice`): DM decision, timed
 * challenge, Golden Prompt bar, incoming-event warning, urgent Squawk alert, celebration toast and
 * calm peek. The slot stamps each card's lane (`data-lane`); opportunity CTAs are `.tactile-gold`.
 * Buttons keep ≥ 44px hit areas.
 */
import type {
  ActiveChallengeState,
  GoldenPromptState,
  PendingEventWarning,
} from "../core/domain-types";
import type { SquawkBanner, SquawkDmDecision } from "../core/squawk-types";
import { button, el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import type { ToastItem } from "./event-toast-model";
import { TOAST_ICONS } from "./event-toast-model";
import {
  challengeGoalText,
  challengeProgressRatio,
  challengeRewardText,
  challengeTimerText,
  goldenClaimLabel,
  goldenTimer,
  goldenTitle,
} from "./notice-model";
import { appendEmojiText } from "./reaction-icons";
import { createAvatar, createSquawkLogo } from "./squawk-feed";
import { bannerChannelText, bannerLabel, displayName, lineText } from "./squawk-model";

/** Golden bar nodes that tick every frame (title, countdown, Claim label). */
export interface GoldenCard {
  readonly element: HTMLDivElement;
  readonly title: HTMLSpanElement;
  readonly timer: HTMLSpanElement;
  readonly claim: HTMLButtonElement;
}

/** Active timed DM challenge bar nodes updated every frame via guarded writes. */
export interface ChallengeCard {
  readonly element: HTMLDivElement;
  readonly goal: HTMLSpanElement;
  readonly timer: HTMLSpanElement;
  readonly reward: HTMLSpanElement;
}

function card(kind: string): HTMLDivElement {
  const node = el("div", `notice is-${kind}`);
  node.dataset["kind"] = kind;
  return node;
}

function textBlock(meta: string | HTMLElement, body: string): HTMLSpanElement {
  const txt = el("span", "notice-txt");
  const metaNode = typeof meta === "string" ? el("span", "notice-meta", meta) : meta;
  const msg = el("span", "notice-msg");
  appendEmojiText(msg, body);
  txt.append(metaNode, msg);
  return txt;
}

function closeButton(label: string, onClick: () => void): HTMLButtonElement {
  const close = button("icon-btn notice-x");
  close.setAttribute("aria-label", label);
  close.append(icon("x", "icon-sm"));
  close.addEventListener("click", onClick);
  return close;
}

/** One-tap coworker DM decision with Decline / Accept. */
export function buildDmCard(
  decision: SquawkDmDecision,
  uncensored: boolean,
  onAnswer: (accept: boolean) => void,
): HTMLDivElement {
  const sender = displayName(decision.sender);
  const text = lineText(decision.lineId, decision.vars, uncensored);
  const node = card("dm");
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", `Direct message from ${sender}: ${text}`);
  const acts = el("span", "notice-acts");
  const decline = button("tactile-btn");
  appendEmojiText(decline, decision.declineLabel);
  decline.addEventListener("click", () => {
    onAnswer(false);
  });
  const accept = button("tactile-btn tactile-gold");
  appendEmojiText(accept, decision.acceptLabel);
  accept.addEventListener("click", () => {
    onAnswer(true);
  });
  acts.append(decline, accept);
  node.append(createAvatar(decision.sender), textBlock(`${sender} · DM`, text), acts);
  return node;
}

/** The docked Golden Prompt bar: sparkle · title · countdown · Claim. */
export function buildGoldenCard(onClaim: () => void): GoldenCard {
  const element = card("golden");
  const title = el("span", "notice-msg golden-title");
  const timer = el("span", "notice-timer num");
  const txt = el("span", "notice-txt");
  txt.append(title, timer);
  const claim = button("tactile-btn tactile-gold notice-cta", "Claim");
  claim.addEventListener("click", onClaim);
  element.append(icon("golden-prompt", "notice-icon"), txt, claim);
  return { element, title, timer, claim };
}

/** Per-frame Golden Prompt writes (guarded). */
export function updateGoldenCard(nodes: GoldenCard, golden: GoldenPromptState): void {
  const isActive = golden.phase === "active";
  writeText(nodes.title, goldenTitle(golden));
  writeText(nodes.timer, goldenTimer(golden));
  writeAttr(nodes.element, "data-phase", golden.phase);
  writeAttr(nodes.claim, "aria-label", isActive ? null : goldenClaimLabel(golden));
  writeHidden(nodes.claim, isActive);
}

/** One-line heads-up before an incident (red) or a Golden Prompt (gold). */
export function buildWarningCard(warning: PendingEventWarning): HTMLDivElement {
  const isIncident = warning.kind === "incident";
  const node = card(isIncident ? "incident" : "heads-up");
  node.setAttribute("role", "status");
  const msg = el("span", "notice-txt");
  msg.append(el("span", "notice-msg", warning.message));
  node.append(icon(isIncident ? "alert" : "golden-prompt", "notice-icon"), msg);
  return node;
}

/** Live timed DM challenge banner: bolt · goal · countdown · reward preview + `--p` bar. */
export function buildChallengeCard(): ChallengeCard {
  const element = card("challenge");
  element.setAttribute("role", "status");
  const goal = el("span", "notice-msg challenge-goal");
  const timer = el("span", "notice-timer num");
  const txt = el("span", "notice-txt");
  txt.append(goal, timer);
  const reward = el("span", "notice-reward num challenge-reward");
  element.append(icon("bolt", "notice-icon"), txt, reward);
  return { element, goal, timer, reward };
}

/** Per-frame Active Challenge writes (guarded). */
export function updateChallengeCard(nodes: ChallengeCard, challenge: ActiveChallengeState): void {
  writeText(nodes.goal, challengeGoalText(challenge));
  writeText(nodes.timer, challengeTimerText(challenge));
  const rewardText = challengeRewardText(challenge.rewardDollars, challenge.rewardXp);
  writeText(nodes.reward, rewardText);
  writeHidden(nodes.reward, rewardText === "");
  writeStyle(nodes.element, "--p", challengeProgressRatio(challenge).toFixed(3));
}

function buildSquawkBannerCard(
  kind: "urgent" | "peek",
  dismissLabel: string,
  banner: SquawkBanner,
  uncensored: boolean,
  onOpen: () => void,
  onDismiss: () => void,
): HTMLDivElement {
  const text = lineText(banner.lineId, banner.vars, uncensored);
  const node = card(kind);
  const main = button("notice-main");
  main.setAttribute("aria-label", bannerLabel(banner, text));
  const meta = el("span", "notice-meta");
  const more = banner.count > 1 ? ` · +${String(banner.count - 1)} more` : "";
  meta.append(
    el("b", "", displayName(banner.sender)),
    document.createTextNode(` · ${bannerChannelText(banner.channelId)}${more}`),
  );
  main.append(createAvatar(banner.sender, true), textBlock(meta, text));
  main.addEventListener("click", onOpen);
  node.append(main, closeButton(dismissLabel, onDismiss));
  return node;
}

/** Urgent Squawk alert: tap to open the channel, ✕ to dismiss. */
export function buildUrgentCard(
  banner: SquawkBanner,
  uncensored: boolean,
  onOpen: () => void,
  onDismiss: () => void,
): HTMLDivElement {
  return buildSquawkBannerCard("urgent", "Dismiss alert", banner, uncensored, onOpen, onDismiss);
}

/**
 * Calm Squawk peek: a lively full-width chat card (big avatar, "Squawk · Name · #channel", the
 * witty line clamped to two lines, an "Open" cue) — tap opens Squawk, ✕ dismisses. A hairline
 * along the bottom drains over `visibleMs` so the player can see how long it stays.
 */
export function buildPeekCard(
  banner: SquawkBanner,
  uncensored: boolean,
  handlers: { readonly onOpen: () => void; readonly onDismiss: () => void },
  visibleMs: number,
): HTMLDivElement {
  const text = lineText(banner.lineId, banner.vars, uncensored);
  const node = card("peek");
  writeStyle(node, "--peek-ms", `${String(visibleMs)}ms`);
  const main = button("notice-main peek-main");
  main.setAttribute("aria-label", `${bannerLabel(banner, text)}. Open Squawk.`);
  const meta = el("span", "notice-meta peek-meta");
  const more = banner.count > 1 ? ` · +${String(banner.count - 1)} more` : "";
  meta.append(
    createSquawkLogo(14, "peek-logo"),
    el("b", "", displayName(banner.sender)),
    document.createTextNode(` · ${bannerChannelText(banner.channelId)}${more}`),
  );
  const open = el("span", "peek-open", "Open");
  open.append(icon("chev", "icon-sm"));
  main.append(createAvatar(banner.sender), textBlock(meta, text), open);
  main.addEventListener("click", handlers.onOpen);
  const life = el("span", "peek-life");
  life.setAttribute("aria-hidden", "true");
  node.append(main, closeButton("Dismiss message peek", handlers.onDismiss), life);
  return node;
}

function toastCardKind(kind: ToastItem["kind"]): string {
  if (kind === "perf_review") return "perf";
  if (kind === "challenge_ok") return "toast-ok";
  if (kind === "challenge_fail") return "toast-warn";
  return "toast";
}

/** One celebration toast (milestone / perf review / achievement / challenge outcome / offline). */
export function buildToastCard(toast: ToastItem, onDismiss: () => void): HTMLDivElement {
  const node = card(toastCardKind(toast.kind));
  node.setAttribute("role", "status");
  const txt = el("span", "notice-txt");
  txt.append(el("span", "notice-msg notice-title", toast.title));
  if (toast.body !== "") txt.append(el("span", "notice-meta", toast.body));
  node.append(icon(TOAST_ICONS[toast.kind], "notice-icon"), txt);
  if (toast.reward !== null) node.append(el("span", "chip chip-ok num", toast.reward));
  node.append(closeButton("Dismiss notification", onDismiss));
  return node;
}
