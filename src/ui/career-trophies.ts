/**
 * Badges & Endings tabs for the Career panel (`career-panel.ts`):
 * - Badges tab: collection hero + shelf jump chips, Just Unlocked spotlight, Next Up progress
 *   rows (`career-badges-hero.ts`), 5 category shelves with 48px SVG medallions, and drill-in detail.
 * - Endings tab: ending cards + neutral tactile Endless Mode / Replay actions.
 */
import type { AchievementCategory } from "../core/content/act23/schemas-act23";
import type { GameState } from "../core/state";
import { createMedallion, getCategoryMeta } from "./badge-icons";
import type { MedallionState } from "./badge-icons";
import { createBadgesHero } from "./career-badges-hero";
import type { BadgesHeroView } from "./career-badges-hero";
import { createCareerStickersShelf } from "./career-stickers";
import type { CareerStickersShelf } from "./career-stickers";
import type { BadgeShelfModel, BadgeTileModel } from "./career-model";
import { buildBadgesOverview } from "./career-model";
import { button, el, icon, writeHidden, writeStyle, writeText } from "./dom";

export { createCareerEndingsTab, type CareerEndingsTab } from "./career-endings";

export interface CareerBadgesTab {
  render(
    state: GameState,
    unseenIds: ReadonlySet<string>,
    freshStickerIds?: ReadonlySet<string>,
  ): void;
  /** Closes inline detail view first; returns true if detail was open. */
  back(): boolean;
  reset(): void;
}

interface DetailNodes {
  readonly root: HTMLElement;
  readonly backBtn: HTMLButtonElement;
  readonly art: HTMLDivElement;
  readonly title: HTMLHeadingElement;
  readonly chips: HTMLDivElement;
  readonly progWrap: HTMLDivElement;
  readonly progMeter: HTMLSpanElement;
  readonly progText: HTMLSpanElement;
  readonly desc: HTMLParagraphElement;
  readonly tip: HTMLParagraphElement;
}

function tileVisualState(tile: BadgeTileModel): MedallionState {
  if (tile.unlocked) return "unlocked";
  return tile.isMasked ? "secret" : "locked";
}

function tileAriaLabel(tile: BadgeTileModel): string {
  const newTag = tile.isNew ? ", new" : "";
  if (tile.unlocked) return `${tile.title}, Unlocked${newTag}`;
  if (tile.isMasked) return `Secret, Secret`;
  const prog = `${String(tile.progress.current)} of ${String(tile.progress.target)}`;
  return `${tile.title}, Locked, ${prog}`;
}

function stateChipLabel(tile: BadgeTileModel): string {
  if (tile.unlocked) return `Unlocked in Act ${String(tile.act)}`;
  return tile.isMasked ? "Secret" : "Locked";
}

function buildDetailNodes(onBack: () => void): DetailNodes {
  const root = el("section", "badge-detail");
  root.hidden = true;
  root.setAttribute("aria-labelledby", "badge-detail-title");
  const backBtn = button("btn btn-ghost badge-back");
  backBtn.append(icon("back", "icon-sm"), el("span", "", "Badges"));
  backBtn.addEventListener("click", onBack);
  const art = el("div", "badge-detail-art");
  const title = el("h3", "badge-detail-title");
  title.id = "badge-detail-title";
  const chips = el("div", "badge-detail-chips");
  const headText = el("div", "badge-detail-head-txt");
  headText.append(title, chips);
  const card = el("div", "badge-detail-card");
  card.append(art, headText);
  const progWrap = el("div", "badge-detail-prog");
  const progMeter = el("span", "meter meter-accent");
  const progText = el("span", "num badge-detail-prog-txt");
  progWrap.append(progMeter, progText);
  const desc = el("p", "badge-detail-desc");
  const tipBox = el("div", "badge-detail-tip");
  const tip = el("p", "badge-detail-tip-txt");
  tipBox.append(el("span", "badge-detail-tip-lbl", "Unlock tip"), tip);
  root.append(backBtn, card, progWrap, desc, tipBox);
  return { root, backBtn, art, title, chips, progWrap, progMeter, progText, desc, tip };
}

function buildBadgeTileButton(
  tile: BadgeTileModel,
  onSelect: (id: string) => void,
): HTMLButtonElement {
  const visual = tileVisualState(tile);
  const btn = button("badge-tile");
  btn.dataset["id"] = tile.id;
  btn.dataset["cat"] = tile.category;
  btn.dataset["state"] = visual;
  if (tile.isNew) btn.dataset["fresh"] = "true";
  btn.append(createMedallion(tile.iconId, tile.category, visual, "sm"));
  btn.append(el("span", "badge-tile-title", tile.isMasked ? "Secret" : tile.title));
  if (tile.unlocked && tile.isNew) {
    btn.append(el("span", "badge badge-accent badge-tile-new", "NEW"));
  } else if (!tile.unlocked && !tile.isMasked && tile.progress.ratio > 0) {
    const prog = el("span", "badge-tile-prog");
    const bar = el("span", "meter meter-accent");
    writeStyle(bar, "--p", tile.progress.ratio.toFixed(3));
    prog.append(bar);
    btn.append(prog);
  }
  btn.setAttribute("aria-label", tileAriaLabel(tile));
  btn.addEventListener("click", () => {
    onSelect(tile.id);
  });
  return btn;
}

function buildShelfSection(shelf: BadgeShelfModel, onSelect: (id: string) => void): HTMLElement {
  const sec = el("section", "badge-shelf");
  sec.dataset["cat"] = shelf.category;
  const heading = el("h3", "career-sec-h bdg-shelf-head");
  heading.id = `bdg-shelf-${shelf.category}`;
  heading.tabIndex = -1;
  const count = `${String(shelf.unlockedCount)}/${String(shelf.totalCount)}`;
  const miniMeter = el("span", "meter meter-accent bdg-shelf-meter");
  miniMeter.setAttribute("aria-hidden", "true");
  writeStyle(miniMeter, "--p", (shelf.unlockedCount / Math.max(1, shelf.totalCount)).toFixed(3));
  heading.append(
    icon(shelf.iconId, "icon-sm"),
    el("span", "", shelf.label),
    el("span", "num bdg-shelf-count", count),
    miniMeter,
  );
  const grid = el("ul", "badge-grid");
  for (const tile of shelf.badges) {
    const li = el("li");
    li.append(buildBadgeTileButton(tile, onSelect));
    grid.append(li);
  }
  sec.append(heading, grid);
  return sec;
}

function fillDetail(nodes: DetailNodes, tile: BadgeTileModel): void {
  nodes.art.replaceChildren(
    createMedallion(tile.iconId, tile.category, tileVisualState(tile), "lg"),
  );
  writeText(nodes.title, tile.title);
  const catChip = el("span", "chip", getCategoryMeta(tile.category).label);
  const stateChip = el("span", tile.unlocked ? "chip chip-ok" : "chip", stateChipLabel(tile));
  nodes.chips.replaceChildren(catChip, stateChip);
  writeHidden(nodes.progWrap, tile.isMasked);
  writeStyle(nodes.progMeter, "--p", tile.progress.ratio.toFixed(3));
  writeText(
    nodes.progText,
    tile.unlocked ? `${tile.progress.text} · Complete` : `${tile.progress.text} progress`,
  );
  writeText(nodes.desc, tile.description);
  writeText(nodes.tip, tile.tip);
}

class BadgesTabController implements CareerBadgesTab {
  private readonly stickers: CareerStickersShelf = createCareerStickersShelf();
  private readonly hero: BadgesHeroView;
  private readonly shelvesWrap = el("div", "badge-shelves");
  private readonly gridBody = el("div", "badge-grid-body");
  private readonly detail: DetailNodes;
  private detailId: string | null = null;
  private allTiles: readonly BadgeTileModel[] = [];
  private lastSig = "";

  constructor(panel: HTMLElement) {
    this.hero = createBadgesHero(
      (cat, behavior) => {
        this.jumpToShelf(cat, behavior);
      },
      (id) => {
        this.openDetail(id, true);
      },
    );
    this.gridBody.append(
      this.stickers.element,
      this.hero.hero,
      this.hero.spotlight,
      this.hero.nextUp,
      this.shelvesWrap,
    );
    this.detail = buildDetailNodes(() => {
      this.back();
    });
    panel.append(this.gridBody, this.detail.root);
  }

  render(
    state: GameState,
    unseenIds: ReadonlySet<string>,
    freshStickerIds?: ReadonlySet<string>,
  ): void {
    this.stickers.render(state, freshStickerIds);
    const overview = buildBadgesOverview(state, unseenIds);
    this.allTiles = overview.shelves.flatMap((shelf) => shelf.badges);
    this.hero.render(overview);
    const sig = this.allTiles
      .map((t) => `${t.id}:${t.unlocked ? "1" : "0"}:${t.isNew ? "n" : ""}:${t.progress.text}`)
      .join("|");
    if (sig !== this.lastSig) {
      this.lastSig = sig;
      this.rebuildShelves(overview.shelves);
    }
    if (this.detailId !== null) this.openDetail(this.detailId, false);
  }

  back(): boolean {
    if (this.detailId === null) return this.stickers.back();
    const prevId = this.detailId;
    this.detailId = null;
    writeHidden(this.detail.root, true);
    writeHidden(this.gridBody, false);
    this.shelvesWrap.querySelector<HTMLButtonElement>(`[data-id="${prevId}"]`)?.focus();
    return true;
  }

  reset(): void {
    this.stickers.reset();
    this.detailId = null;
    writeHidden(this.detail.root, true);
    writeHidden(this.gridBody, false);
  }

  private rebuildShelves(shelves: readonly BadgeShelfModel[]): void {
    const active = document.activeElement;
    const focusedId =
      active instanceof HTMLElement && this.shelvesWrap.contains(active)
        ? active.dataset["id"]
        : null;
    this.shelvesWrap.replaceChildren(
      ...shelves.map((shelf) =>
        buildShelfSection(shelf, (id) => {
          this.openDetail(id, true);
        }),
      ),
    );
    if (focusedId) {
      this.shelvesWrap.querySelector<HTMLButtonElement>(`[data-id="${focusedId}"]`)?.focus();
    }
  }

  private jumpToShelf(category: AchievementCategory, behavior: ScrollBehavior): void {
    const heading = this.shelvesWrap.querySelector<HTMLElement>(`#bdg-shelf-${category}`);
    if (!heading) return;
    heading.scrollIntoView({ block: "start", behavior });
    heading.focus({ preventScroll: true });
  }

  private openDetail(id: string, moveFocus: boolean): void {
    const tile = this.allTiles.find((item) => item.id === id);
    if (!tile) return;
    this.detailId = id;
    fillDetail(this.detail, tile);
    writeHidden(this.gridBody, true);
    writeHidden(this.detail.root, false);
    if (moveFocus) this.detail.backBtn.focus();
  }
}

/** Creates the Badges tab with hero progress, spotlight, next-up, and 48px medallion shelves. */
export function createCareerBadgesTab(panel: HTMLElement): CareerBadgesTab {
  return new BadgesTabController(panel);
}
