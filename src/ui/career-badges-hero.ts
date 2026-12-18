/**
 * DOM builders for the Career Badges collection hero (`.bdg-hero`), Just Unlocked spotlight
 * (`.bdg-spotlight`), and Next Up rows (`.bdg-next`), split out of `career-trophies.ts`.
 */
import type { AchievementCategory } from "../core/content/act23/schemas-act23";
import { createMedallion } from "./badge-icons";
import { selectNextUp, selectSpotlight } from "./career-badges-next";
import type { BadgeShelfModel, BadgesOverview, BadgeTileModel } from "./career-model";
import { prefersReducedMotion } from "./document-prefs";
import { button, el, icon, writeHidden, writeStyle, writeText } from "./dom";

export interface BadgesHeroView {
  readonly hero: HTMLElement;
  readonly spotlight: HTMLElement;
  readonly nextUp: HTMLElement;
  render(overview: BadgesOverview): void;
}

function isReducedMotion(): boolean {
  return document.documentElement.dataset["reducedMotion"] === "true" || prefersReducedMotion();
}

function buildJumpChip(
  shelf: BadgeShelfModel,
  onJump: (category: AchievementCategory) => void,
): HTMLButtonElement {
  const chip = button("bdg-jump");
  chip.dataset["cat"] = shelf.category;
  const frac = `${String(shelf.unlockedCount)}/${String(shelf.totalCount)}`;
  chip.setAttribute("aria-label", `Jump to ${shelf.label}, ${frac}`);
  chip.append(icon(shelf.iconId, "icon-sm"), el("span", "num", frac));
  chip.addEventListener("click", () => {
    onJump(shelf.category);
  });
  return chip;
}

function buildNextRow(tile: BadgeTileModel, onSelect: (id: string) => void): HTMLButtonElement {
  const row = button("bdg-next-row");
  row.dataset["id"] = tile.id;
  row.setAttribute("aria-label", `${tile.title}, ${tile.progress.text}`);
  const info = el("span", "bdg-next-info");
  const top = el("span", "bdg-next-top");
  top.append(
    el("span", "bdg-next-title", tile.title),
    el("span", "bdg-next-frac num", tile.progress.text),
  );
  const meter = el("span", "meter meter-accent");
  writeStyle(meter, "--p", tile.progress.ratio.toFixed(3));
  info.append(top, meter);
  row.append(createMedallion(tile.iconId, tile.category, "locked", "xs"), info);
  row.addEventListener("click", () => {
    onSelect(tile.id);
  });
  return row;
}

function renderSpotlight(
  wrap: HTMLElement,
  overview: BadgesOverview,
  onSelect: (id: string) => void,
): void {
  const spot = selectSpotlight(overview);
  writeHidden(wrap, spot === null);
  if (spot === null) return;
  const head = el("div", "bdg-spot-head");
  head.append(el("h3", "career-sec-h", "Just unlocked"), el("span", "badge badge-accent", "NEW"));
  const btn = button("bdg-spot-btn");
  const txt = el("span", "bdg-spot-txt");
  const desc =
    spot.extraCount > 0
      ? `${spot.primary.description} (+${String(spot.extraCount)} more new)`
      : spot.primary.description;
  txt.append(el("span", "bdg-spot-title", spot.primary.title), el("span", "bdg-spot-desc", desc));
  btn.append(createMedallion(spot.primary.iconId, spot.primary.category, "unlocked", "md"), txt);
  btn.addEventListener("click", () => {
    onSelect(spot.primary.id);
  });
  wrap.replaceChildren(head, btn);
}

function buildHeroShell() {
  const hero = el("section", "bdg-hero");
  const numEl = el("span", "bdg-hero-num num");
  const pctEl = el("span", "bdg-hero-pct num");
  const top = el("div", "bdg-hero-top");
  top.append(numEl, pctEl);
  const meter = el("span", "meter meter-accent bdg-hero-meter");
  const jumps = el("div", "bdg-jumps");
  hero.append(top, meter, jumps);
  const spotlight = el("section", "bdg-spotlight");
  spotlight.hidden = true;
  const nextUp = el("section", "bdg-next");
  nextUp.hidden = true;
  const nextList = el("div", "bdg-next-list");
  nextUp.append(el("h3", "career-sec-h", "Next up"), nextList);
  return { hero, numEl, pctEl, meter, jumps, spotlight, nextUp, nextList };
}

function heroSig(
  overview: BadgesOverview,
  spot: ReturnType<typeof selectSpotlight>,
  nextTiles: readonly BadgeTileModel[],
): string {
  return [
    overview.shelves.map((s) => `${s.category}:${String(s.unlockedCount)}`).join(","),
    spot ? `${spot.primary.id}:${String(spot.extraCount)}` : "",
    nextTiles.map((t) => `${t.id}:${t.progress.text}`).join(","),
  ].join("|");
}

/** Creates hero summary + shelf jump chips, Just Unlocked spotlight, and Next Up progress list. */
export function createBadgesHero(
  onJump: (category: AchievementCategory, behavior: ScrollBehavior) => void,
  onSelect: (id: string) => void,
): BadgesHeroView {
  const dom = buildHeroShell();
  let lastSig = "";

  return {
    hero: dom.hero,
    spotlight: dom.spotlight,
    nextUp: dom.nextUp,
    render(overview) {
      writeText(dom.numEl, `${String(overview.unlockedCount)} / ${String(overview.totalCount)}`);
      writeText(dom.pctEl, `${String(overview.pct)}%`);
      const ratio = overview.unlockedCount / Math.max(1, overview.totalCount);
      writeStyle(dom.meter, "--p", ratio.toFixed(3));
      const nextTiles = selectNextUp(overview, 3);
      const sig = heroSig(overview, selectSpotlight(overview), nextTiles);
      if (sig === lastSig) return;
      lastSig = sig;
      const behavior = (): ScrollBehavior => (isReducedMotion() ? "auto" : "smooth");
      dom.jumps.replaceChildren(
        ...overview.shelves.map((shelf) =>
          buildJumpChip(shelf, (cat) => {
            onJump(cat, behavior());
          }),
        ),
      );
      renderSpotlight(dom.spotlight, overview, onSelect);
      writeHidden(dom.nextUp, nextTiles.length === 0);
      dom.nextList.replaceChildren(...nextTiles.map((tile) => buildNextRow(tile, onSelect)));
    },
  };
}
