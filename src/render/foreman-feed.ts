/**
 * Era 2 Foreman Feed (`ol.feed`, spec §3.2.2): the editor's stage in the foreman era. Cards are
 * pooled by key and rebuilt only on signature change; the list is append-only + removal (never
 * re-sorted), newest at the bottom, auto-scrolled to the end while the player is already there.
 * Tap a pending card → `StartReviewHunk` (the inspector opens above). The pile-up row offers
 * `Sweep N (YOLO)` → `YoloSweep`. Skips all writes outside the foreman era.
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeDisabled, writeHidden, writeText } from "./dom";
import { eraFor } from "./era-model";
import { buildFeed } from "./feed-card-model";
import type { FeedCard, FeedPile, RecentAccept } from "./feed-card-model";
import type { RenderContext, RenderView } from "./view";

/** Accepted cards linger this long (sliding out) before they leave the feed. */
export const ACCEPT_LINGER_MS = 600;
const NEAR_END_PX = 48;

interface CardNode {
  readonly item: HTMLLIElement;
  signature: string;
}

function buildHandoffNode(handoff: FeedCard["handoff"]): HTMLSpanElement {
  const node = el("span", "feed-handoff");
  if (handoff === null) {
    node.hidden = true;
    return node;
  }
  node.dataset["h"] = handoff.kind;
  if (handoff.iconId !== null) node.append(icon(handoff.iconId, "icon-xs"));
  node.append(el("span", "", handoff.text));
  return node;
}

function buildCard(card: FeedCard, onTap: (hunkId: string) => void): CardNode {
  const item = el("li", "feed-row");
  const face = button("feed-card");
  face.dataset["state"] = card.state;
  const diff = el("span", "feed-diff num");
  diff.append(el("span", "feed-add", card.added), el("span", "feed-rem", card.removed));
  const badge = el("span", "feed-badge", card.badge);
  badge.hidden = card.badge === "";
  if (card.isCrit) badge.prepend(icon("crit", "icon-xs"));
  face.append(
    icon(card.iconId, "icon-xs feed-glyph"),
    el("span", "feed-file", card.file),
    diff,
    badge,
    buildHandoffNode(card.handoff),
    el("span", "feed-agent", card.agent),
  );
  face.setAttribute("aria-label", card.ariaLabel);
  face.disabled = card.hunkId === null;
  const hunkId = card.hunkId;
  if (hunkId !== null) {
    face.addEventListener("click", () => {
      onTap(hunkId);
    });
  }
  item.append(face);
  return { item, signature: card.signature };
}

export class ForemanFeed implements RenderView {
  readonly element = el("ol", "feed");
  private readonly rows = new Map<string, CardNode>();
  private readonly recent = new Map<string, RecentAccept & { readonly untilMs: number }>();
  private readonly pile = el("li", "feed-pile");
  private readonly pileText = el("span", "feed-pile-text num");
  private readonly sweep = button("tactile-btn tactile-sm feed-sweep hit");
  private lingerTimer: ReturnType<typeof setTimeout> | undefined;
  private lastState: GameState | null = null;

  constructor(private readonly ctx: RenderContext) {
    this.element.setAttribute("aria-label", "PR feed");
    this.sweep.addEventListener("click", () => {
      this.ctx.dispatch({ type: "YoloSweep" });
    });
    this.pile.append(el("span", "feed-paper"), this.pileText, this.sweep);
    this.pile.hidden = true;
    this.element.append(this.pile);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    this.noteAccepts(events);
    if (eraFor(state) !== "foreman") return;
    this.render(state);
  }

  destroy(): void {
    clearTimeout(this.lingerTimer);
    this.rows.clear();
    this.element.remove();
  }

  private render(state: GameState): void {
    const now = performance.now();
    for (const [id, accept] of this.recent) if (accept.untilMs <= now) this.recent.delete(id);
    const model = buildFeed(state, this.recent);
    const isNearEnd =
      this.element.scrollHeight - this.element.scrollTop - this.element.clientHeight < NEAR_END_PX;
    const added = this.sync(model.cards);
    this.renderPile(model.pile);
    if (added && isNearEnd) this.element.scrollTop = this.element.scrollHeight;
  }

  /** Reuses rows by key; rebuilds a row only when its signature changed. Returns whether rows were added. */
  private sync(cards: readonly FeedCard[]): boolean {
    const keep = new Set(cards.map((card) => card.key));
    for (const [key, node] of this.rows) {
      if (keep.has(key)) continue;
      node.item.remove();
      this.rows.delete(key);
    }
    let added = false;
    let prev: Element | null = null;
    for (const card of cards) {
      let node = this.rows.get(card.key);
      if (node !== undefined && node.signature !== card.signature) {
        const fresh = buildCard(card, this.onTap);
        node.item.replaceWith(fresh.item);
        node = fresh;
        this.rows.set(card.key, fresh);
      }
      if (node === undefined) {
        node = buildCard(card, this.onTap);
        this.rows.set(card.key, node);
        added = true;
      }
      const expected: Element | null =
        prev === null ? this.element.firstElementChild : prev.nextElementSibling;
      if (expected !== node.item)
        (prev ?? this.element).insertAdjacentElement(
          prev === null ? "afterbegin" : "afterend",
          node.item,
        );
      prev = node.item;
    }
    return added;
  }

  private renderPile(pile: FeedPile | null): void {
    writeHidden(this.pile, pile === null);
    if (this.element.lastElementChild !== this.pile) this.element.append(this.pile);
    if (pile === null) return;
    writeText(this.pileText, pile.text);
    writeHidden(this.sweep, !pile.canSweep);
    writeText(this.sweep, pile.sweepText);
    writeDisabled(this.sweep, !pile.canSweep);
    writeAttr(this.pile, "aria-label", `${pile.text}${pile.canSweep ? `. ${pile.sweepText}` : ""}`);
  }

  /** Remembers fresh accepts (cash + crit) so their cards linger and slide out. */
  private noteAccepts(events: readonly DomainEvent[]): void {
    const untilMs = performance.now() + (this.ctx.prefs().reducedMotion ? 0 : ACCEPT_LINGER_MS);
    const crits = new Set<string>();
    for (const event of events) if (event.type === "HunkCritted") crits.add(event.hunkId);
    let any = false;
    for (const event of events) {
      if (event.type !== "HunkAccepted") continue;
      this.recent.set(event.hunkId, {
        dollars: event.bountyDollars,
        isCrit: crits.has(event.hunkId),
        untilMs,
      });
      any = true;
    }
    if (!any || untilMs <= performance.now()) return;
    clearTimeout(this.lingerTimer);
    this.lingerTimer = setTimeout(() => {
      if (this.lastState !== null && eraFor(this.lastState) === "foreman")
        this.render(this.lastState);
    }, ACCEPT_LINGER_MS + 16);
  }

  private readonly onTap = (hunkId: string): void => {
    this.ctx.dispatch({ type: "StartReviewHunk", hunkId });
  };
}
