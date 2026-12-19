/** Inline prompt-stage model tier switcher pill, radiogroup strip & dry-tank caret pop (§2.5). */
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { buildTierPillModel, DRY_CUE_DWELL_MS, STRIP_IDLE_COLLAPSE_MS } from "./tier-pill-model";
import type { TierPillModel, TierStripTile } from "./tier-pill-model";
import type { Dispatch } from "./view";

export interface TierPillOptions {
  readonly onJumpToShop?: () => void;
  readonly nowMs?: () => number;
}
export interface TierPillView {
  readonly element: HTMLDivElement;
  update(state: GameState, reducedMotion: boolean): void;
  reset(): void;
  destroy(): void;
}
type TileRef = readonly [HTMLButtonElement, HTMLSpanElement, HTMLSpanElement, HTMLSpanElement];

function buildDom() {
  const root = el("div", "tier-switcher");
  root.hidden = true;
  const [pill, pillIcon, pillName, caret, strip] = [
    button("tactile-btn tactile-sm tier-pill"),
    icon("tier-starter", "icon-sm tier-pill-icon"),
    el("span", "tier-pill-name"),
    el("span", "tier-pill-caret"),
    el("div", "tier-strip"),
  ];
  caret.append(icon("chev-down", "icon-xs"));
  pill.setAttribute("aria-expanded", "false");
  pill.append(pillIcon, pillName, caret);
  strip.setAttribute("role", "radiogroup");
  strip.setAttribute("aria-label", "Model tier");
  root.append(pill, strip);
  return { root, pill, pillIcon, pillName, caret, strip };
}

function makeTile(t: TierStripTile, onPick: (id: string) => void): TileRef {
  const btn = button("tactile-btn tactile-sm tier-tile");
  btn.setAttribute("role", "radio");
  const [spd, unit, wt, c, dsk] = [
    el("span", "tier-tile-speed"),
    el("span", "tier-tile-unit", "tok/s"),
    el("span", "tier-tile-weight"),
    el("span", "tier-tile-compact num"),
    el("span", "tier-tile-desktop num"),
  ];
  c.append(spd, unit, wt);
  btn.append(icon(t.iconId, "icon-sm tier-tile-icon"), c, dsk);
  btn.addEventListener("click", () => {
    onPick(t.modelId);
  });
  return [btn, spd, wt, dsk];
}

class TierPillController implements TierPillView {
  private readonly dom = buildDom();
  readonly element = this.dom.root;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private tiles: TileRef[] = [];
  private sig = "";
  private open = false;
  private locked = false;
  private wasVisible: boolean | null = null;
  private drySince: number | null = null;

  constructor(
    private readonly dispatch: Dispatch,
    private readonly opts: TierPillOptions,
  ) {
    this.dom.pill.addEventListener("click", () => {
      if (!this.locked) this.setOpen(!this.open);
    });
    this.dom.strip.addEventListener("keydown", this.onStripKey);
  }

  update(state: GameState, reduced: boolean): void {
    const m = buildTierPillModel(state);
    this.locked = m.isFinaleMax;
    if (m.isFinaleMax) this.setOpen(false);
    if (this.wasVisible === false && m.pillVisible && !reduced)
      this.flash(this.element, "data-appear", "pop", 400);
    this.wasVisible = m.pillVisible;
    writeHidden(this.element, !m.pillVisible);
    if (!m.pillVisible) {
      this.setOpen(false);
      this.drySince = null;
      return;
    }
    const use = this.dom.pillIcon.querySelector("use");
    if (use) writeAttr(use, "href", `#i-${m.currentIconId}`);
    writeText(this.dom.pillName, m.isFinaleMax ? `${m.currentName} · ×∞` : m.currentName);
    writeAttr(this.dom.pill, "aria-label", m.pillAriaLabel);
    writeAttr(this.dom.pill, "aria-disabled", m.isFinaleMax ? "true" : null);
    writeAttr(this.element, "data-stance", m.stanceActive ? "true" : null);
    this.syncStrip(m);
    this.stepDryCue(m, reduced);
  }

  reset(): void {
    this.setOpen(false);
    this.drySince = null;
  }

  destroy(): void {
    this.setOpen(false);
    for (const id of this.timers.values()) clearTimeout(id);
    this.timers.clear();
    this.element.remove();
  }

  private syncStrip(m: TierPillModel): void {
    const sig = `${m.tiles.map((t) => t.modelId).join(",")}|${m.ghost?.upgradeId ?? ""}|${m.ghost?.priceText ?? ""}`;
    if (sig !== this.sig) {
      this.sig = sig;
      this.tiles = m.tiles.map((t) => makeTile(t, this.onPick));
      const kids: HTMLElement[] = this.tiles.map(([b]) => b);
      if (m.ghost) {
        const g = button("tactile-btn tactile-sm tier-ghost");
        g.append(icon("lock", "icon-xs"), el("span", "tier-ghost-price num", m.ghost.priceText));
        g.setAttribute("aria-label", m.ghost.ariaLabel);
        g.setAttribute("title", m.ghost.ariaLabel);
        g.addEventListener("click", () => {
          this.setOpen(false);
          this.opts.onJumpToShop?.();
        });
        kids.push(g);
      }
      this.dom.strip.replaceChildren(...kids);
    }
    m.tiles.forEach((t, i) => {
      const ref = this.tiles[i];
      if (!ref) return;
      const [btn, spd, wt, dsk] = ref;
      writeAttr(btn, "aria-checked", t.selected ? "true" : "false");
      writeAttr(btn, "aria-label", t.ariaLabel);
      writeAttr(btn, "title", t.ariaLabel);
      writeAttr(btn, "aria-disabled", m.isFinaleMax ? "true" : null);
      writeAttr(btn, "data-selected", t.selected ? "true" : null);
      writeAttr(btn, "data-affordable", t.affordable ? "true" : "false");
      writeText(spd, t.speedCompact);
      writeText(wt, t.weightCompact);
      writeHidden(wt, t.weightCompact === "");
      writeText(dsk, t.desktopLabel);
    });
  }

  private stepDryCue(m: TierPillModel, reduced: boolean): void {
    const app = this.element.closest<HTMLElement>(".app");
    const era = app?.dataset["era"];
    const eraHidden = era === "foreman" || era === "org" || era === "finale";
    const blocked =
      document.querySelector("dialog[open]") !== null ||
      (app !== null &&
        (eraHidden ||
          app.hasAttribute("data-morph") ||
          app.hasAttribute("data-converge") ||
          app.hasAttribute("data-takeover")));
    if (!m.dryCueEligible || blocked) {
      this.drySince = null;
      return;
    }
    const now =
      this.opts.nowMs?.() ?? (typeof performance !== "undefined" ? performance.now() : Date.now());
    if (this.drySince === null) {
      this.drySince = now;
      return;
    }
    if (now - this.drySince < DRY_CUE_DWELL_MS) return;
    this.drySince = null;
    this.flash(this.dom.caret, "data-dry-cue", reduced ? "hold" : "pop", reduced ? 1200 : 400);
    this.dispatch({ type: "MarkDryCueShown" });
  }

  private flash(node: HTMLElement, attr: string, val: string, ms: number): void {
    node.setAttribute(attr, val);
    clearTimeout(this.timers.get(attr));
    this.timers.set(
      attr,
      setTimeout(() => {
        node.removeAttribute(attr);
      }, ms),
    );
  }

  private setOpen(open: boolean): void {
    if (this.open === open) return;
    this.open = open;
    writeAttr(this.element, "data-expanded", open ? "true" : null);
    writeAttr(this.dom.pill, "aria-expanded", open ? "true" : "false");
    clearTimeout(this.timers.get("idle"));
    if (open) {
      this.timers.set(
        "idle",
        setTimeout(() => {
          this.setOpen(false);
        }, STRIP_IDLE_COLLAPSE_MS),
      );
      document.addEventListener("pointerdown", this.onOut, true);
      document.addEventListener("keydown", this.onEsc, true);
      const activeTile = this.tiles.find(
        ([btn]) => btn.getAttribute("aria-checked") === "true",
      )?.[0];
      (activeTile ?? this.tiles[0]?.[0])?.focus();
      return;
    }
    document.removeEventListener("pointerdown", this.onOut, true);
    document.removeEventListener("keydown", this.onEsc, true);
  }

  private readonly onPick = (modelId: string): void => {
    if (this.locked) return;
    this.dispatch({ type: "SelectModel", modelId });
    const was = this.open;
    this.setOpen(false);
    if (was) this.dom.pill.focus();
  };

  private readonly onOut = (e: PointerEvent): void => {
    if (e.target instanceof Node && !this.element.contains(e.target)) this.setOpen(false);
  };

  private readonly onEsc = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    this.setOpen(false);
    this.dom.pill.focus();
  };

  private readonly onStripKey = (e: KeyboardEvent): void => {
    if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || this.tiles.length === 0) return;
    const i = this.tiles.findIndex(([b]) => b === document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    this.tiles[
      (i + (e.key === "ArrowRight" ? 1 : -1) + this.tiles.length) % this.tiles.length
    ]?.[0].focus();
    if (this.open) {
      clearTimeout(this.timers.get("idle"));
      this.timers.set(
        "idle",
        setTimeout(() => {
          this.setOpen(false);
        }, STRIP_IDLE_COLLAPSE_MS),
      );
    }
  };
}

/** Creates the guarded-write inline prompt-stage tier switcher pill + strip view. */
export function createTierPill(dispatch: Dispatch, options: TierPillOptions = {}): TierPillView {
  return new TierPillController(dispatch, options);
}
