/**
 * Career "Laptop lid" collectible stickers shelf (`section.stk-shelf`, spec §2.6): mounted as the
 * first shelf inside the Badges tab (never a 5th tab). Hidden until the player owns their first
 * sticker, so Act 1 second 0 and early Career stay unchanged. Owned stickers render die-cut art
 * (`sticker-art.ts`) and open an inline detail card with passive, flavor and drop info; unowned
 * slots render dashed outlines with `?` and reveal their hint (or `???` for legendary).
 */
import { getStickerDef } from "../core/content/v6/stickers";
import type { StickerPassiveKind } from "../core/content/v6/stickers";
import { selectStickersView } from "../core/selectors/v6-selectors";
import type { StickerShelfItem, StickersView } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { createStickerArt } from "./sticker-art";

export interface CareerStickersShelf {
  readonly element: HTMLElement;
  render(state: GameState, freshIds?: ReadonlySet<string>): void;
  /** Closes inline sticker detail first; returns true if detail was open. */
  back(): boolean;
  reset(): void;
}

const RARITY_LABELS: Readonly<Record<StickerShelfItem["rarity"], string>> = {
  common: "Common",
  rare: "Rare",
  legendary: "Legendary",
};

const PASSIVE_LABELS: Readonly<Record<StickerPassiveKind, (amount: number) => string>> = {
  cashPct: (n) => `+${String(Math.round(n * 100))}% cash`,
  critPp: (n) => `+${String(Math.round(n * 100))}pp crit`,
  speedPct: (n) => `+${String(Math.round(n * 100))}% speed`,
  xpPct: (n) => `+${String(Math.round(n * 100))}% XP`,
  vibeWinPp: (n) => `+${String(Math.round(n * 100))}% vibe odds`,
  offlinePct: (n) => `+${String(Math.round(n * 100))}% offline`,
  mergeLordSec: (n) => `+${String(Math.round(n))}s Merge Lord`,
  necromancerPct: (n) => `+${String(Math.round(n * 100))}% Necromancer`,
  incidentLossPct: (n) => `-${String(Math.round(n * 100))}% incident churn`,
  usersPerShipPct: (n) => `+${String(Math.round(n * 100))}% users`,
  oneShotPp: (n) => `+${(n * 100).toFixed(1)}% One-Shot`,
  comboDecayPct: (n) => `-${String(Math.round(n * 100))}% combo decay`,
};

/** Summarizes aggregated active passives across all owned stickers. */
export function formatStickerBonuses(items: readonly StickerShelfItem[]): string {
  const totals = new Map<StickerPassiveKind, number>();
  for (const item of items) {
    if (!item.owned) continue;
    const def = getStickerDef(item.id);
    if (def === undefined) continue;
    totals.set(def.passiveKind, (totals.get(def.passiveKind) ?? 0) + def.passiveAmount);
  }
  const parts: string[] = [];
  for (const [kind, amount] of totals) {
    if (amount > 0) parts.push(PASSIVE_LABELS[kind](amount));
  }
  return parts.length > 0 ? `Passive bonuses: ${parts.join(" · ")}` : "";
}

/** Accessible label for one sticker slot button. */
export function stickerSlotAriaLabel(item: StickerShelfItem, isFresh: boolean): string {
  const rarity = RARITY_LABELS[item.rarity];
  if (item.owned) {
    return `${item.name}, ${rarity}, ${item.passiveText}${isFresh ? ", new" : ""}`;
  }
  if (item.rarity === "legendary") return "Secret legendary sticker, locked";
  return `Locked ${rarity} sticker. ${item.hint}`;
}

interface DetailNodes {
  readonly root: HTMLElement;
  readonly art: HTMLDivElement;
  readonly title: HTMLHeadingElement;
  readonly chips: HTMLDivElement;
  readonly closeBtn: HTMLButtonElement;
  readonly passive: HTMLParagraphElement;
  readonly flavor: HTMLParagraphElement;
  readonly hintLbl: HTMLSpanElement;
  readonly hintTxt: HTMLParagraphElement;
}

function buildDetailNodes(onClose: () => void): DetailNodes {
  const root = el("aside", "stk-detail");
  root.hidden = true;
  root.setAttribute("aria-label", "Sticker details");
  const art = el("div", "stk-detail-art");
  const title = el("h4", "stk-detail-title");
  const chips = el("div", "stk-detail-chips");
  const meta = el("div", "stk-detail-meta");
  meta.append(title, chips);
  const closeBtn = button("icon-btn stk-detail-close");
  closeBtn.setAttribute("aria-label", "Close sticker details");
  closeBtn.append(icon("x", "icon-sm"));
  closeBtn.addEventListener("click", onClose);
  const head = el("div", "stk-detail-head");
  head.append(art, meta, closeBtn);
  const passive = el("p", "stk-detail-passive");
  const flavor = el("p", "stk-detail-flavor");
  const hintLbl = el("span", "stk-detail-hint-lbl");
  const hintTxt = el("p", "stk-detail-hint-txt");
  const hintBox = el("div", "stk-detail-hint");
  hintBox.append(hintLbl, hintTxt);
  root.append(head, passive, flavor, hintBox);
  return { root, art, title, chips, closeBtn, passive, flavor, hintLbl, hintTxt };
}

function fillStickerDetail(nodes: DetailNodes, item: StickerShelfItem): void {
  if (item.owned) {
    nodes.art.replaceChildren(createStickerArt(item.id, "sticker-detail"));
  } else {
    nodes.art.replaceChildren(el("span", "stk-ghost stk-ghost-lg", "?"));
  }
  const lockedTitle = item.rarity === "legendary" ? "Secret sticker" : "Locked sticker";
  writeText(nodes.title, item.owned ? item.name : lockedTitle);
  const rarityChip = el("span", `chip stk-rarity-${item.rarity}`, RARITY_LABELS[item.rarity]);
  const statusChip = el(
    "span",
    item.owned ? "chip chip-ok" : "chip",
    item.owned ? "Owned" : "Locked",
  );
  nodes.chips.replaceChildren(rarityChip, statusChip);
  writeHidden(nodes.passive, !item.owned);
  writeText(nodes.passive, item.owned ? item.passiveText : "");
  writeHidden(nodes.flavor, !item.owned);
  writeText(nodes.flavor, item.owned ? `“${item.flavor}”` : "");
  writeText(nodes.hintLbl, item.owned ? "How it dropped" : "Unlock hint");
  const unlockedHint =
    item.rarity === "legendary" && item.hint === "???"
      ? "Dropped from a legendary career feat."
      : item.hint;
  const lockedHint = item.rarity === "legendary" ? "???" : item.hint;
  writeText(nodes.hintTxt, item.owned ? unlockedHint : lockedHint);
}

function buildSlotButton(
  item: StickerShelfItem,
  isFresh: boolean,
  isSelected: boolean,
  onSelect: (id: string) => void,
): HTMLButtonElement {
  const btn = button("stk-tile");
  btn.dataset["id"] = item.id;
  btn.dataset["owned"] = item.owned ? "true" : "false";
  btn.dataset["rarity"] = item.rarity;
  if (isFresh && item.owned) btn.dataset["fresh"] = "true";
  btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
  btn.setAttribute("aria-label", stickerSlotAriaLabel(item, isFresh));
  if (item.owned) {
    btn.append(createStickerArt(item.id, "sticker-lid"));
    if (isFresh) btn.append(el("span", "badge badge-accent badge-dot stk-dot"));
  } else {
    btn.append(el("span", "stk-ghost", "?"));
  }
  btn.addEventListener("click", () => {
    onSelect(item.id);
  });
  return btn;
}

function shelfSignature(view: StickersView, freshIds: ReadonlySet<string>): string {
  const parts = view.items.map(
    (item) =>
      `${item.id}:${item.owned ? "1" : "0"}:${item.unseen || freshIds.has(item.id) ? "n" : ""}`,
  );
  return `${String(view.visible)}|${parts.join(",")}`;
}

class StickersShelfController implements CareerStickersShelf {
  readonly element = el("section", "stk-shelf");
  private readonly countEl = el("span", "num stk-count");
  private readonly lid = el("ul", "stk-lid");
  private readonly bonusesEl = el("p", "stk-bonuses");
  private readonly detail: DetailNodes;
  private items: readonly StickerShelfItem[] = [];
  private selectedId: string | null = null;
  private lastSig = "";

  constructor() {
    this.element.hidden = true;
    this.element.setAttribute("aria-label", "Laptop lid stickers");
    const head = el("div", "stk-head");
    head.append(el("h3", "career-sec-h", "Laptop lid"), this.countEl);
    this.lid.setAttribute("aria-label", "16 sticker slots");
    const lidFrame = el("div", "stk-lid-frame");
    lidFrame.append(this.lid);
    this.detail = buildDetailNodes(() => {
      this.back();
    });
    this.element.append(head, lidFrame, this.bonusesEl, this.detail.root);
  }

  render(state: GameState, freshIds: ReadonlySet<string> = new Set()): void {
    const view = selectStickersView(state);
    this.items = view.items;
    writeHidden(this.element, !view.visible);
    if (!view.visible) return;
    writeText(this.countEl, `Stickers ${String(view.ownedCount)}/${String(view.totalCount)}`);
    const bonuses = formatStickerBonuses(view.items);
    writeText(this.bonusesEl, bonuses);
    writeHidden(this.bonusesEl, bonuses === "");
    const sig = shelfSignature(view, freshIds);
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    this.rebuildLid(view.items, freshIds);
    this.syncDetail();
  }

  back(): boolean {
    if (this.selectedId === null) return false;
    const prevId = this.selectedId;
    this.selectedId = null;
    writeHidden(this.detail.root, true);
    const tile = this.lid.querySelector<HTMLButtonElement>(`[data-id="${prevId}"]`);
    if (tile !== null) {
      writeAttr(tile, "aria-pressed", "false");
      tile.focus();
    }
    return true;
  }

  reset(): void {
    if (this.selectedId === null) return;
    const prevId = this.selectedId;
    this.selectedId = null;
    writeHidden(this.detail.root, true);
    const tile = this.lid.querySelector<HTMLButtonElement>(`[data-id="${prevId}"]`);
    if (tile !== null) writeAttr(tile, "aria-pressed", "false");
  }

  private rebuildLid(items: readonly StickerShelfItem[], freshIds: ReadonlySet<string>): void {
    const active = document.activeElement;
    const focusedId =
      active instanceof HTMLElement && this.lid.contains(active) ? active.dataset["id"] : undefined;
    this.lid.replaceChildren(
      ...items.map((item) => {
        const li = el("li", "stk-slot");
        const isFresh = item.unseen || freshIds.has(item.id);
        li.append(
          buildSlotButton(item, isFresh, item.id === this.selectedId, (id) => {
            this.toggleSelect(id);
          }),
        );
        return li;
      }),
    );
    if (focusedId !== undefined && focusedId !== "") {
      this.lid.querySelector<HTMLButtonElement>(`[data-id="${focusedId}"]`)?.focus();
    }
  }

  private toggleSelect(id: string): void {
    if (this.selectedId === id) {
      this.back();
      return;
    }
    this.selectedId = id;
    for (const btn of this.lid.querySelectorAll<HTMLButtonElement>(".stk-tile")) {
      writeAttr(btn, "aria-pressed", btn.dataset["id"] === id ? "true" : "false");
    }
    this.syncDetail();
  }

  private syncDetail(): void {
    const item =
      this.selectedId === null
        ? undefined
        : this.items.find((entry) => entry.id === this.selectedId);
    writeHidden(this.detail.root, item === undefined);
    if (item !== undefined) fillStickerDetail(this.detail, item);
  }
}

/** Creates the Career Badges "Laptop lid" stickers shelf (`section.stk-shelf`). */
export function createCareerStickersShelf(): CareerStickersShelf {
  return new StickersShelfController();
}
