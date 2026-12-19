/**
 * PR Card (`div.pr-card`, top of the editor): calm two-line strip with plain `#N` identity +
 * wide single-line title + right-aligned Review Queue & latched Flow mug, over a 3px progress
 * rail carrying its own `done/target` count. Guarded writes only.
 */
import type { DomainEvent } from "../core/events";
import { getActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import { selectEraState } from "../core/selectors/v6-selectors";
import { selectTeachTheBotView } from "../core/selectors/v9-selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import { flowMugModel } from "./editor-flow";
import { buildPrCard } from "./pr-card-model";
import type { PrCardModel } from "./pr-card-model";
import { createPrCreditChip } from "./pr-credit-view";
import type { PrCreditChip } from "./pr-credit-view";
import type { Dispatch } from "./view";

/** How long the "PR #N → CI" stamp stays on the card. */
const STAMP_MS = 900;

export interface PrCardView {
  readonly element: HTMLDivElement;
  update(state: GameState, events: readonly DomainEvent[]): void;
  destroy(): void;
}

interface CardParts {
  readonly root: HTMLDivElement;
  readonly badge: HTMLSpanElement;
  readonly badgePrefix: HTMLSpanElement;
  readonly badgeText: HTMLSpanElement;
  readonly title: HTMLSpanElement;
  readonly body: HTMLDivElement;
  readonly tray: HTMLSpanElement;
  readonly trust: HTMLSpanElement;
  readonly count: HTMLSpanElement;
  readonly stamp: HTMLSpanElement;
  readonly mug: HTMLButtonElement;
  readonly ringText: HTMLSpanElement;
  readonly mugText: HTMLSpanElement;
}

function buildMug(): Pick<CardParts, "mug" | "ringText" | "mugText"> {
  const mug = button("flow-mug");
  const ring = el("span", "ring");
  ring.setAttribute("aria-hidden", "true");
  const ringText = el("span", "ring-text num");
  ring.append(icon("mug"), ringText);
  const mugText = el("span", "mug-text");
  mugText.setAttribute("aria-hidden", "true");
  mug.append(ring, mugText);
  return { mug, ringText, mugText };
}

function buildHead(parts: Omit<CardParts, "root" | "body">, trailing: HTMLElement | null) {
  const head = el("div", "pr-card-head");
  const extras = el("span", "pr-card-extras");
  if (trailing) extras.append(trailing);
  extras.append(parts.mug);
  head.append(parts.badge, parts.title, extras);
  return head;
}

function buildParts(trailing: HTMLElement | null): CardParts {
  const badgePrefix = el("span", "sr-only", "PR ");
  const badgeText = el("span", "num");
  const badge = el("span", "pr-card-badge");
  badge.append(badgePrefix, badgeText);
  const tray = el("span", "pr-tray");
  tray.setAttribute("aria-hidden", "true");
  const stamp = el("span", "pr-card-stamp num");
  stamp.setAttribute("aria-hidden", "true");
  stamp.hidden = true;
  const count = el("span", "pr-card-count num");
  count.setAttribute("aria-hidden", "true");
  const trust = el("span", "pr-card-trust num");
  trust.setAttribute("aria-hidden", "true");
  trust.hidden = true;
  const body = el("div", "pr-card-body");
  body.append(tray, trust, count);
  const rest = {
    badge,
    badgePrefix,
    badgeText,
    title: el("span", "pr-card-title"),
    tray,
    trust,
    count,
    stamp,
    ...buildMug(),
  };
  const root = el("div", "pr-card");
  root.setAttribute("role", "group");
  root.append(buildHead(rest, trailing), body);
  return { ...rest, root, body };
}

const BAR_SEGS = ["reviewed", "caught", "accepted"] as const;

function syncBarTray(tray: HTMLSpanElement, model: PrCardModel): void {
  if (tray.dataset["bar"] !== "true" || tray.childElementCount !== BAR_SEGS.length) {
    tray.replaceChildren(
      ...BAR_SEGS.map((seg) => {
        const node = el("i", "pr-bar-seg");
        node.dataset["seg"] = seg;
        return node;
      }),
    );
  }
  writeAttr(tray, "data-bar", "true");
  writeAttr(tray, "data-dense", null);
  const widths = [model.bar.reviewedPct, model.bar.caughtPct, model.bar.acceptedPct];
  widths.forEach((width, index) => {
    const seg = tray.children[index];
    if (seg instanceof HTMLElement) writeStyle(seg, "--w", width);
  });
}

/** Rebuilds the tray only when the mode or block count changes; afterwards only attributes/widths flip. */
function syncTray(tray: HTMLSpanElement, model: PrCardModel): void {
  if (model.isBar) {
    syncBarTray(tray, model);
    return;
  }
  if (tray.dataset["bar"] === "true" || tray.childElementCount !== model.blocks.length) {
    tray.replaceChildren(
      ...model.blocks.map(() => {
        const block = el("i", "pr-block");
        block.append(
          icon("check", "pr-block-ico pr-ico-ok"),
          icon("wrench", "pr-block-ico pr-ico-fix"),
        );
        return block;
      }),
    );
  }
  writeAttr(tray, "data-bar", null);
  writeStyle(tray, "--n", String(Math.max(1, model.blocks.length)));
  writeAttr(tray, "data-dense", model.isDense ? "true" : null);
  model.blocks.forEach((state, index) => {
    const block = tray.children[index];
    if (block) writeAttr(block, "data-state", state);
  });
}

function renderCard(parts: CardParts, model: PrCardModel): void {
  const showRail = model.hasTicket && model.blocks.length > 1;
  const numText = model.badge.startsWith("PR ") ? model.badge.slice(3) : model.badge;
  writeAttr(parts.root, "data-ready", model.isReady ? "true" : null);
  writeHidden(parts.badge, !model.hasTicket);
  writeText(parts.badgePrefix, model.badge.startsWith("PR ") ? "PR " : "");
  writeText(parts.badgeText, numText);
  writeText(parts.title, model.title);
  writeAttr(parts.title, "title", model.title);
  writeHidden(parts.count, !model.hasTicket);
  writeText(parts.count, model.countText);
  writeHidden(parts.body, !model.hasTicket);
  syncTray(parts.tray, model);
  writeHidden(parts.tray, !showRail);
}

function renderExtras(parts: CardParts, state: GameState, showFlow: boolean): boolean {
  const mug = flowMugModel(state.flow);
  writeHidden(parts.mug, !showFlow);
  writeStyle(parts.mug, "--fill", mug.fill);
  writeClass(parts.mug, "is-ready", mug.isReady);
  writeClass(parts.mug, "is-active", mug.isActive);
  writeAttr(parts.mug, "aria-label", mug.label);
  writeAttr(parts.mug, "aria-disabled", mug.isReady ? null : "true");
  writeText(parts.ringText, mug.ringText);
  writeText(parts.mugText, mug.isReady ? "Flow ready" : mug.text);
  return mug.isReady;
}

function openedTicketNumber(events: readonly DomainEvent[]): number | null {
  let opened: number | null = null;
  for (const event of events) {
    if (event.type === "PrStageEntered" && event.stage === "ci") opened = event.ticketNumber;
  }
  return opened;
}

function renderPriyaTrust(parts: CardParts, state: GameState): string {
  const teach = selectTeachTheBotView(state);
  const visible = teach.priyaCaughtCount > 0 || teach.priyaSkipsBoilerplate;
  writeHidden(parts.trust, !visible);
  if (!visible) return "";
  const chipText = teach.priyaCaughtCount > 0 ? `P×${String(teach.priyaCaughtCount)}` : "P·skip";
  writeText(parts.trust, chipText);
  const partsSpoken: string[] = [];
  if (teach.priyaCaughtCount > 0)
    partsSpoken.push(`Priya caught ${String(teach.priyaCaughtCount)}`);
  if (teach.priyaSkipsBoilerplate) partsSpoken.push("Priya skips boilerplate");
  return ` ${partsSpoken.join(". ")}.`;
}

/** Updates the slim ticket strip + hidden credit model (keeps aria-label & count bump). */
function renderCardWithCredit(parts: CardParts, credit: PrCreditChip, state: GameState): void {
  const snapshot = getActivePrStageSnapshot(state);
  const model = buildPrCard(snapshot);
  renderCard(parts, model);
  const spokenTrust = model.hasTicket ? renderPriyaTrust(parts, state) : "";
  if (!model.hasTicket) writeHidden(parts.trust, true);
  const spokenCredit = credit.update(snapshot, parts.count);
  writeHidden(credit.element, true);
  writeAttr(parts.root, "aria-label", `${model.ariaLabel}${spokenCredit}${spokenTrust}`);
  writeAttr(parts.root, "data-compact", selectEraState(state).era === "org" ? "true" : null);
}

function createStampController(parts: CardParts) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    show(ticketNumber: number): void {
      writeText(parts.stamp, `PR #${String(ticketNumber)} → CI`);
      writeHidden(parts.stamp, false);
      writeClass(parts.stamp, "is-stamping", false);
      writeClass(parts.root, "is-stamping", false);
      parts.stamp.getBoundingClientRect();
      writeClass(parts.stamp, "is-stamping", true);
      writeClass(parts.root, "is-stamping", true);
      clearTimeout(timer);
      timer = setTimeout(() => {
        writeHidden(parts.stamp, true);
        writeClass(parts.stamp, "is-stamping", false);
        writeClass(parts.root, "is-stamping", false);
      }, STAMP_MS);
    },
    destroy(): void {
      clearTimeout(timer);
      parts.stamp.remove();
    },
  };
}

/** Creates the PR Card; mounts the transient `PR #N → CI` stamp over `stampHost` (the editor). */
export function createPrCard(
  dispatch: Dispatch,
  trailing: HTMLElement | null = null,
  stampHost: HTMLElement | null = null,
): PrCardView {
  const parts = buildParts(trailing);
  const credit = createPrCreditChip();
  credit.element.hidden = true;
  parts.body.append(credit.element);
  (stampHost ?? parts.root).append(parts.stamp);
  const stamp = createStampController(parts);
  let isMugReady = false;
  let hasShownFlow = false;
  parts.mug.addEventListener("click", () => {
    if (isMugReady) dispatch({ type: "TriggerFlowState" });
  });
  return {
    element: parts.root,
    update(state, events) {
      renderCardWithCredit(parts, credit, state);
      const flowActive = state.flow.meter > 0 || state.flow.activeRemainingSec > 0;
      if (flowActive) hasShownFlow = true;
      else if (state.clock.elapsedSec < 1) hasShownFlow = false;
      isMugReady = renderExtras(parts, state, hasShownFlow);
      const opened = openedTicketNumber(events);
      if (opened !== null) stamp.show(opened);
    },
    destroy() {
      stamp.destroy();
      credit.destroy();
      parts.root.remove();
    },
  };
}
