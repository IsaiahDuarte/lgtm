/**
 * DOM builders for the single Notification Slot's five cards (`div.notice`): DM decision, docked
 * Golden Prompt bar, incoming-event warning, urgent Squawk alert and one celebration toast. Each card
 * is one calm full-width row; buttons keep ≥ 44px hit areas.
 */
import type { GoldenPromptState, PendingEventWarning } from "../core/domain-types";
import type { SquawkBanner, SquawkDmDecision } from "../core/squawk-types";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import type { ToastItem } from "./event-toast-model";
import { TOAST_ICONS } from "./event-toast-model";
import { goldenClaimLabel, goldenTimer, goldenTitle } from "./notice-model";
import { createAvatar } from "./squawk-feed";
import { bannerChannelText, bannerLabel, displayName, lineText } from "./squawk-model";

/** Golden bar nodes that tick every frame (title, countdown, Claim label). */
export interface GoldenCard {
  readonly element: HTMLDivElement;
  readonly title: HTMLSpanElement;
  readonly timer: HTMLSpanElement;
  readonly claim: HTMLButtonElement;
}

function card(kind: string): HTMLDivElement {
  const node = el("div", `notice is-${kind}`);
  node.dataset["kind"] = kind;
  return node;
}

function textBlock(meta: string | HTMLElement, body: string): HTMLSpanElement {
  const txt = el("span", "notice-txt");
  const metaNode = typeof meta === "string" ? el("span", "notice-meta", meta) : meta;
  txt.append(metaNode, el("span", "notice-msg", body));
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
  const decline = button("btn", decision.declineLabel);
  decline.addEventListener("click", () => {
    onAnswer(false);
  });
  const accept = button("btn btn-primary", decision.acceptLabel);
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
  const claim = button("btn btn-golden", "Claim");
  claim.addEventListener("click", onClaim);
  element.append(icon("sparkle", "notice-icon"), txt, claim);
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
  node.append(icon(isIncident ? "alert" : "sparkle", "notice-icon"), msg);
  return node;
}

/** Urgent Squawk alert: tap to open the channel, ✕ to dismiss. */
export function buildUrgentCard(
  banner: SquawkBanner,
  uncensored: boolean,
  onOpen: () => void,
  onDismiss: () => void,
): HTMLDivElement {
  const text = lineText(banner.lineId, banner.vars, uncensored);
  const node = card("urgent");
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
  node.append(main, closeButton("Dismiss alert", onDismiss));
  return node;
}

/** One celebration toast (milestone / perf review / achievement / offline catch-up). */
export function buildToastCard(toast: ToastItem, onDismiss: () => void): HTMLDivElement {
  const node = card(toast.kind === "perf_review" ? "perf" : "toast");
  node.setAttribute("role", "status");
  const txt = el("span", "notice-txt");
  txt.append(el("span", "notice-msg notice-title", toast.title));
  if (toast.body !== "") txt.append(el("span", "notice-meta", toast.body));
  node.append(icon(TOAST_ICONS[toast.kind], "notice-icon"), txt);
  if (toast.reward !== null) node.append(el("span", "chip chip-ok num", toast.reward));
  node.append(closeButton("Dismiss notification", onDismiss));
  return node;
}
