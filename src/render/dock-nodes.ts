/**
 * Clicker Dock DOM: the node tree (offer chip, key row, takeover row) and the guarded writes that
 * paint a `DockModel` onto it. Every key keeps one fixed height; only text, attributes and the
 * progress custom property change, so cycling Prompt → LGTM → Review N/M never moves the layout.
 */
import { button, el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { createFuelGauge } from "./dock-fuel-view";
import type { FuelGaugeView } from "./dock-fuel-view";
import { queuedBadgeText } from "./dock-offer";
import { REVIEW_KEY } from "./dock-review";
import { DockTakeoverRow } from "./dock-takeover";
import type { DockOfferOverride } from "./dock-takeover";
import type { DockModel, DockOffer, DockPrimary, DockSecondary } from "./dock-types";

export interface DockNodes {
  readonly root: HTMLDivElement;
  readonly row: HTMLDivElement;
  readonly takeover: DockTakeoverRow;
  readonly offer: HTMLButtonElement;
  readonly offerLabel: HTMLSpanElement;
  readonly offerQueue: HTMLSpanElement;
  readonly primary: HTMLButtonElement;
  readonly latchIcon: HTMLSpanElement;
  readonly label: HTMLSpanElement;
  readonly reward: HTMLSpanElement;
  readonly streak: HTMLSpanElement;
  /** `CRIT PRIMED` chip after a Reasoning thinking-bubble tap, until the next crit. */
  readonly primed: HTMLSpanElement;
  readonly sub: HTMLSpanElement;
  readonly fuel: FuelGaugeView;
  readonly secondary: HTMLButtonElement;
  readonly secondaryLabel: HTMLSpanElement;
  readonly secondaryReward: HTMLSpanElement;
  readonly secondarySub: HTMLSpanElement;
  readonly secondaryKbd: HTMLElement;
}

function hiddenKbd(text: string): HTMLElement {
  const kbd = el("kbd", "kbd-hint", text);
  kbd.setAttribute("aria-hidden", "true");
  return kbd;
}

type PrimaryNodes = Pick<
  DockNodes,
  "primary" | "latchIcon" | "label" | "reward" | "streak" | "primed" | "sub" | "fuel"
>;

function buildPrimary(): PrimaryNodes {
  const primary = button("tactile-btn tactile-approve dock-primary");
  primary.setAttribute("aria-keyshortcuts", "Space");
  const fill = el("span", "dock-fill");
  fill.setAttribute("aria-hidden", "true");
  const text = el("span", "dock-text");
  const labelRow = el("span", "dock-lbl-row");
  const latchIcon = el("span", "dock-latch-ico");
  latchIcon.setAttribute("aria-hidden", "true");
  latchIcon.append(icon("lock", "icon-xs"));
  latchIcon.hidden = true;
  const label = el("span", "dock-lbl");
  const reward = el("span", "dock-reward num");
  reward.hidden = true;
  const streak = el("span", "dock-streak num");
  streak.hidden = true;
  const primed = el("span", "dock-primed", "CRIT PRIMED");
  primed.hidden = true;
  labelRow.append(latchIcon, label, reward, streak, primed);
  const sub = el("span", "dock-sub");
  const fuel = createFuelGauge();
  text.append(labelRow, sub, fuel.element);
  primary.append(fill, text, hiddenKbd("Space"));
  return { primary, latchIcon, label, reward, streak, primed, sub, fuel };
}

type SecondaryNodes = Pick<
  DockNodes,
  "secondary" | "secondaryLabel" | "secondaryReward" | "secondarySub" | "secondaryKbd"
>;

function buildSecondary(): SecondaryNodes {
  const secondary = button("tactile-btn dock-secondary");
  const fill = el("span", "dock-fill");
  fill.setAttribute("aria-hidden", "true");
  const text = el("span", "dock-text");
  const labelRow = el("span", "dock-lbl-row");
  const secondaryLabel = el("span", "dock-lbl");
  const secondaryReward = el("span", "dock-reward num");
  labelRow.append(secondaryLabel, secondaryReward);
  const secondarySub = el("span", "dock-sub num");
  text.append(labelRow, secondarySub);
  const secondaryKbd = hiddenKbd(REVIEW_KEY);
  secondary.append(fill, text, secondaryKbd);
  secondary.hidden = true;
  return { secondary, secondaryLabel, secondaryReward, secondarySub, secondaryKbd };
}

function buildOffer(): Pick<DockNodes, "offer" | "offerLabel" | "offerQueue"> {
  const offer = button("tactile-btn tactile-sm dock-offer hit");
  const offerDot = el("i", "dock-offer-dot");
  offerDot.setAttribute("aria-hidden", "true");
  const offerLabel = el("span", "dock-offer-lbl");
  const offerQueue = el("span", "dock-offer-queue num");
  offerQueue.setAttribute("aria-hidden", "true");
  offerQueue.hidden = true;
  offer.append(offerDot, offerLabel, offerQueue);
  offer.hidden = true;
  return { offer, offerLabel, offerQueue };
}

/** Builds the dock tree; `pops` floats above the whole dock (including `.dock-offer`). */
export function buildDockNodes(pops: HTMLElement): DockNodes {
  const root = el("div", "dock");
  const offer = buildOffer();
  const row = el("div", "dock-row");
  const main = buildPrimary();
  const side = buildSecondary();
  row.append(main.primary, side.secondary);
  const takeover = new DockTakeoverRow();
  root.append(offer.offer, row, takeover.element, pops);
  return { root, row, takeover, ...offer, ...main, ...side };
}

/** What the offer chip shows: a minimized takeover offer (Sprout) joins the head of the queue. */
interface OfferView {
  readonly label: string;
  readonly queuedCount: number;
  readonly isStartable: boolean;
}

function offerView(offer: DockOffer | null, override: DockOfferOverride | null): OfferView | null {
  if (override) {
    return { label: override.label, queuedCount: 1 + (offer?.queuedCount ?? 0), isStartable: true };
  }
  return offer;
}

/** Paints the persistent offer chip (hidden only while a takeover owns the dock row). */
export function renderDockOffer(
  nodes: DockNodes,
  offer: DockOffer | null,
  override: DockOfferOverride | null,
): void {
  const view = offerView(offer, override);
  writeHidden(nodes.offer, view === null || nodes.takeover.isActive);
  if (view === null) return;
  const badge = queuedBadgeText(view.queuedCount);
  writeText(nodes.offerLabel, view.label);
  writeHidden(nodes.offerQueue, badge === null);
  writeText(nodes.offerQueue, badge ?? "");
  const more = badge === null ? "" : `. ${String(view.queuedCount - 1)} more queued`;
  const wait = view.isStartable ? "" : ". Ready once the current event ends";
  writeAttr(nodes.offer, "aria-label", `${view.label}${more}${wait}`);
  writeAttr(nodes.offer, "aria-disabled", view.isStartable ? null : "true");
}

function renderPrimary(nodes: DockNodes, primary: DockPrimary): void {
  const isLatched = primary.latched === true;
  writeAttr(nodes.primary, "data-focus", primary.focus);
  writeAttr(nodes.primary, "data-latched", isLatched ? "true" : null);
  writeHidden(nodes.latchIcon, !isLatched);
  writeText(nodes.label, primary.label);
  writeHidden(nodes.reward, primary.reward === null);
  writeText(nodes.reward, primary.reward ?? "");
  writeHidden(nodes.streak, primary.streak === null);
  writeText(nodes.streak, primary.streak ?? "");
  writeHidden(nodes.sub, primary.sub === "");
  writeText(nodes.sub, primary.sub);
  nodes.fuel.update(primary.fuel);
  writeAttr(nodes.primary, "aria-label", primary.ariaLabel);
  writeAttr(nodes.primary, "aria-disabled", primary.intent.kind === "wait" ? "true" : null);
  writeStyle(nodes.primary, "--p", (primary.progress ?? 0).toFixed(3));
  writeAttr(nodes.primary, "data-progress", primary.progress === null ? null : "true");
}

function renderSecondary(nodes: DockNodes, secondary: DockSecondary | null): void {
  writeHidden(nodes.secondary, secondary === null);
  writeAttr(nodes.secondary, "data-focus", secondary?.focus ?? null);
  writeStyle(nodes.secondary, "--p", (secondary?.progress ?? 0).toFixed(3));
  writeAttr(
    nodes.secondary,
    "data-progress",
    secondary === null || secondary.progress === null ? null : "true",
  );
  if (secondary === null) return;
  writeText(nodes.secondaryLabel, secondary.label);
  writeText(nodes.secondaryReward, secondary.reward);
  writeText(nodes.secondarySub, secondary.sub);
  writeAttr(nodes.secondary, "aria-label", secondary.ariaLabel);
  writeAttr(nodes.secondary, "aria-keyshortcuts", secondary.key);
  writeAttr(nodes.secondary, "aria-disabled", secondary.command === null ? "true" : null);
  writeHidden(nodes.secondaryKbd, secondary.key === null);
}

/** Paints the key row for a dock snapshot (guarded writes: an idle frame touches nothing). */
export function renderDockModel(nodes: DockNodes, model: DockModel): void {
  renderPrimary(nodes, model.primary);
  renderSecondary(nodes, model.secondary);
}
