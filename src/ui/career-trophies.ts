/**
 * Badges & Endings tabs for the Career Modal (`career-modal.ts`):
 * - Badges tab: summary bar, 5 category shelves with 32px SVG medallions, live progress on locked
 *   badges, dashed `?` secret badges, and inline detail view (Esc/Back returns to grid).
 * - Endings tab: visual cards for both V1 endings (`True Ending` / `LGTM Chaos`) + Endless/Replay.
 */
import type { GameState } from "../core/state";
import { createMedallion, getCategoryMeta } from "./badge-icons";
import type { MedallionState } from "./badge-icons";
import type { BadgeShelfModel, BadgeTileModel, EndingCardModel } from "./career-model";
import { buildBadgesOverview, buildEndingsOverview } from "./career-model";
import { button, el, icon, writeHidden, writeStyle, writeText } from "./dom";
import { THE_PR_ID } from "./v1-model";
import type { Dispatch } from "./view";

export interface CareerBadgesTab {
  render(state: GameState, unseenIds: ReadonlySet<string>): void;
  /** Closes inline detail view first; returns true if detail was open. */
  back(): boolean;
  reset(): void;
}

export interface CareerEndingsTab {
  render(state: GameState): void;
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

function tileStatusLabel(tile: BadgeTileModel): string {
  if (tile.unlocked) return `Unlocked, Act ${String(tile.act)}`;
  if (tile.isMasked) return "Secret badge, locked";
  return `Locked, ${tile.progress.text}`;
}

function stateChipLabel(tile: BadgeTileModel): string {
  if (tile.unlocked) return "Unlocked";
  return tile.isMasked ? "Secret" : "Locked";
}

function buildDetailNodes(onBack: () => void): DetailNodes {
  const root = el("section", "badge-detail");
  root.hidden = true;
  root.setAttribute("aria-labelledby", "badge-detail-title");
  const backBtn = button("btn btn-ghost badge-back");
  backBtn.append(icon("back", "icon-sm"), el("span", "", "Back to badges"));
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
  btn.append(createMedallion(tile.iconId, tile.category, visual, "sm"));
  btn.append(el("span", "badge-tile-title", tile.title));
  if (tile.unlocked) {
    btn.append(el("span", "badge-act-pill", `Act ${String(tile.act)}`));
    if (tile.isNew) btn.append(el("span", "career-new badge-tile-new", "NEW"));
  } else if (!tile.isMasked) {
    const prog = el("span", "badge-tile-prog");
    const bar = el("span", "meter meter-accent");
    writeStyle(bar, "--p", tile.progress.ratio.toFixed(3));
    prog.append(bar, el("span", "num badge-tile-frac", tile.progress.text));
    btn.append(prog);
  }
  btn.setAttribute("aria-label", `${tile.title}. ${tileStatusLabel(tile)}`);
  btn.addEventListener("click", () => {
    onSelect(tile.id);
  });
  return btn;
}

function buildShelfSection(shelf: BadgeShelfModel, onSelect: (id: string) => void): HTMLElement {
  const sec = el("section", "badge-shelf");
  sec.dataset["cat"] = shelf.category;
  const heading = el("h3", "career-sec-h badge-shelf-h");
  const count = `${String(shelf.unlockedCount)}/${String(shelf.totalCount)}`;
  heading.append(
    icon(shelf.iconId, "icon-sm"),
    el("span", "", shelf.label),
    el("span", "num badge-shelf-count", count),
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
  const actChip = el("span", "chip", `Act ${String(tile.act)}`);
  const stateChip = el("span", tile.unlocked ? "chip chip-ok" : "chip", stateChipLabel(tile));
  nodes.chips.replaceChildren(catChip, actChip, stateChip);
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
  private readonly summaryText = el("span", "badge-summary-txt num");
  private readonly summaryMeter = el("span", "meter meter-accent badge-summary-meter");
  private readonly shelvesWrap = el("div", "badge-shelves");
  private readonly gridBody = el("div", "badge-grid-body");
  private readonly detail: DetailNodes;
  private detailId: string | null = null;
  private allTiles: readonly BadgeTileModel[] = [];
  private lastSig = "";

  constructor(panel: HTMLElement) {
    const summary = el("div", "badge-summary");
    summary.append(this.summaryText, this.summaryMeter);
    this.gridBody.append(summary, this.shelvesWrap);
    this.detail = buildDetailNodes(() => {
      this.back();
    });
    panel.append(this.gridBody, this.detail.root);
  }

  render(state: GameState, unseenIds: ReadonlySet<string>): void {
    const overview = buildBadgesOverview(state, unseenIds);
    this.allTiles = overview.shelves.flatMap((shelf) => shelf.badges);
    writeText(this.summaryText, overview.summaryText);
    writeStyle(this.summaryMeter, "--p", (overview.unlockedCount / overview.totalCount).toFixed(3));
    const sig = this.allTiles
      .map((t) => `${t.id}:${t.unlocked ? "1" : "0"}:${t.isNew ? "n" : ""}:${t.progress.text}`)
      .join("|");
    if (sig !== this.lastSig) {
      this.lastSig = sig;
      const active = document.activeElement;
      const focusedId =
        active instanceof HTMLElement && this.shelvesWrap.contains(active)
          ? active.dataset["id"]
          : null;
      this.shelvesWrap.replaceChildren(
        ...overview.shelves.map((shelf) =>
          buildShelfSection(shelf, (id) => {
            this.openDetail(id, true);
          }),
        ),
      );
      if (focusedId) {
        this.shelvesWrap.querySelector<HTMLButtonElement>(`[data-id="${focusedId}"]`)?.focus();
      }
    }
    if (this.detailId !== null) this.openDetail(this.detailId, false);
  }

  back(): boolean {
    if (this.detailId === null) return false;
    const prevId = this.detailId;
    this.detailId = null;
    writeHidden(this.detail.root, true);
    writeHidden(this.gridBody, false);
    this.shelvesWrap.querySelector<HTMLButtonElement>(`[data-id="${prevId}"]`)?.focus();
    return true;
  }

  reset(): void {
    this.detailId = null;
    writeHidden(this.detail.root, true);
    writeHidden(this.gridBody, false);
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

/** Creates the icon-driven Badges tab with 5 visual category shelves and inline detail view. */
export function createCareerBadgesTab(panel: HTMLElement): CareerBadgesTab {
  return new BadgesTabController(panel);
}

function endingBadgeClass(card: EndingCardModel): string {
  if (!card.unlocked) return "chip";
  return card.id === "ending_review_true" ? "chip chip-ok" : "chip chip-sense";
}

function buildEndingCard(card: EndingCardModel): HTMLElement {
  const article = el("article", "ending-card");
  article.dataset["unlocked"] = card.unlocked ? "true" : "false";
  const head = el("div", "ending-card-head");
  const iconId = card.id === "ending_review_true" ? "crown" : "flame";
  head.append(
    icon(card.unlocked ? iconId : "lock", "ending-card-ico"),
    el("h3", "ending-card-title", card.unlocked ? card.title : card.badgeLabel),
    el("span", endingBadgeClass(card), card.unlocked ? card.badgeLabel : "Locked"),
  );
  const tag = card.unlocked ? card.tagline : "Reach Act 3's final PR to unlock this ending.";
  const sum = card.unlocked ? card.summary : "Make your call on 10,482 files changed.";
  article.append(head, el("p", "ending-card-tag", tag), el("p", "ending-card-sum", sum));
  return article;
}

function buildEndingActions(dispatch: Dispatch, onClose: () => void) {
  const wrap = el("div", "ending-actions");
  const endlessBadge = el("span", "chip chip-accent", "Endless Mode Active");
  const endlessBtn = button("btn btn-primary", "Enter Endless Mode");
  const replayBtn = button("btn", "Replay The PR");
  endlessBtn.addEventListener("click", () => {
    dispatch({ type: "EnterEndlessMode" });
    onClose();
  });
  replayBtn.addEventListener("click", () => {
    dispatch({ type: "StartBoss", bossId: THE_PR_ID });
    onClose();
  });
  wrap.append(endlessBadge, endlessBtn, replayBtn);
  return { wrap, endlessBadge, endlessBtn, replayBtn };
}

/** Creates the Endings tab showing both V1 endings and Endless Mode / Replay actions. */
export function createCareerEndingsTab(
  panel: HTMLElement,
  dispatch: Dispatch,
  onClose: () => void,
): CareerEndingsTab {
  const countLine = el("p", "ending-count");
  const cardsWrap = el("div", "ending-cards");
  const actions = buildEndingActions(dispatch, onClose);
  panel.append(countLine, cardsWrap, actions.wrap);
  let lastSig = "";

  return {
    render(state) {
      const m = buildEndingsOverview(state);
      writeText(
        countLine,
        `${String(m.unlockedCount)} / ${String(m.totalCount)} V1 endings unlocked`,
      );
      const sig = m.cards.map((c) => `${c.id}:${c.unlocked ? "1" : "0"}`).join("|");
      if (sig !== lastSig) {
        lastSig = sig;
        cardsWrap.replaceChildren(...m.cards.map(buildEndingCard));
      }
      writeHidden(actions.endlessBadge, !m.endlessActive);
      writeHidden(actions.endlessBtn, !m.endlessUnlocked || m.endlessActive);
      writeHidden(actions.replayBtn, !m.canReplayPr);
      writeHidden(actions.wrap, !m.endlessActive && !m.endlessUnlocked && !m.canReplayPr);
    },
  };
}
