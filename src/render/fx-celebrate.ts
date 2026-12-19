/**
 * V6 celebration layer (`div.fx-celebrate`, spec §1.3): the accessible DOM half of the juice tiers a
 * canvas can't draw well. 10× crit = a ring sweep at the dock key + a key wash + one micro-shake of
 * the dock row; ONE-SHOT = a dim over the editor + a centred `ONE-SHOT · +N hunks` pill with its
 * caption. At most one banner is live (a newer one waits in a 1-slot queue). It sits absolute inside
 * `.app`, so nothing bleeds onto the phone's Upgrades / Squawk / Career views.
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import type { RenderContext, RenderView } from "./view";

const CRIT_RING_THROTTLE_MS = 400;
const CRIT_WASH_MS = 520;
const CRIT_SHAKE_MS = 180;
const BANNER_MS = 1400;
const DIM_MS = 1020;
const CASCADE_DIM_MS = 600;

export interface FxCelebrateOptions {
  /** The dock's primary key (ring origin + wash target). */
  readonly anchor: () => HTMLElement | null;
  /** The editor section the ONE-SHOT dim covers. */
  readonly editor: () => HTMLElement | null;
}

interface Banner {
  readonly title: string;
  readonly caption: string;
  readonly tone: "jackpot" | "incident";
  readonly dimOnly: boolean;
}

/** Banner (or dim-only beat) a batch earns: ONE-SHOT, or an Autopilot cascade's incident dim. */
export function bannerFor(events: readonly DomainEvent[]): Banner | null {
  for (const event of events) {
    if (event.type === "OneShotLanded") {
      const title = `ONE-SHOT · +${String(Math.round(event.creditGranted))} hunks`;
      return { title, caption: event.caption ?? "", tone: "jackpot", dimOnly: false };
    }
    if (event.type === "AutopilotEnded" && event.outcome === "cascade") {
      return { title: "", caption: "", tone: "incident", dimOnly: true };
    }
  }
  return null;
}

class CelebrateController {
  readonly element = el("div", "fx-celebrate");
  private readonly ring = el("i", "fx-ring");
  private readonly dim = el("div", "fx-dim");
  private readonly pill = el("div", "fx-banner");
  private readonly title = el("span", "fx-banner-title num");
  private readonly caption = el("span", "fx-banner-caption");
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private lastRingAtMs = -Infinity;
  private isBannerLive = false;
  private queued: Banner | null = null;

  constructor(private readonly options: FxCelebrateOptions) {
    this.element.setAttribute("aria-hidden", "true");
    this.pill.append(this.title, this.caption);
    this.ring.hidden = true;
    this.dim.hidden = true;
    this.pill.hidden = true;
    this.element.append(this.dim, this.ring, this.pill);
  }

  update(events: readonly DomainEvent[]): void {
    if (events.some((event) => event.type === "HunkCritted")) this.crit();
    const banner = bannerFor(events);
    if (banner === null) return;
    if (this.isBannerLive) this.queued = banner;
    else this.showBanner(banner);
  }

  destroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.element.remove();
  }

  private later(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  private crit(): void {
    const anchor = this.options.anchor();
    if (anchor === null) return;
    writeAttr(anchor, "data-crit", "true");
    const row = anchor.parentElement;
    if (row) writeAttr(row, "data-crit-shake", "true");
    this.later(CRIT_SHAKE_MS, () => {
      if (row) writeAttr(row, "data-crit-shake", null);
    });
    this.later(CRIT_WASH_MS, () => {
      writeAttr(anchor, "data-crit", null);
    });
    const now = performance.now();
    if (now - this.lastRingAtMs < CRIT_RING_THROTTLE_MS) return;
    this.lastRingAtMs = now;
    this.place(this.ring, anchor);
    this.replay(this.ring, CRIT_WASH_MS);
  }

  private showBanner(banner: Banner): void {
    this.isBannerLive = true;
    const editor = this.options.editor();
    if (editor) this.place(this.dim, editor);
    writeAttr(this.dim, "data-tone", banner.tone);
    this.replay(this.dim, banner.dimOnly ? CASCADE_DIM_MS : DIM_MS);
    writeText(this.title, banner.title);
    writeText(this.caption, banner.caption);
    writeHidden(this.caption, banner.caption === "");
    if (!banner.dimOnly) this.replay(this.pill, BANNER_MS);
    this.later(banner.dimOnly ? CASCADE_DIM_MS : BANNER_MS, () => {
      this.isBannerLive = false;
      const next = this.queued;
      this.queued = null;
      if (next) this.showBanner(next);
    });
  }

  /** Shows a one-shot node for `ms` (re-adding restarts its CSS keyframes). */
  private replay(node: HTMLElement, ms: number): void {
    node.hidden = true;
    node.getBoundingClientRect();
    node.hidden = false;
    this.later(ms, () => {
      node.hidden = true;
    });
  }

  /** Positions `node` over `target`'s box in this layer's coordinates. */
  private place(node: HTMLElement, target: Element): void {
    const box = this.element.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    writeStyle(node, "--x", `${(rect.left - box.left).toFixed(1)}px`);
    writeStyle(node, "--y", `${(rect.top - box.top).toFixed(1)}px`);
    writeStyle(node, "--w", `${rect.width.toFixed(1)}px`);
    writeStyle(node, "--h", `${rect.height.toFixed(1)}px`);
  }
}

/** Creates the celebration layer (mount inside `.app`, after the canvas). */
export function createFxCelebrate(_ctx: RenderContext, options: FxCelebrateOptions): RenderView {
  const controller = new CelebrateController(options);
  return {
    element: controller.element,
    update: (_state: GameState, events) => {
      controller.update(events);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
