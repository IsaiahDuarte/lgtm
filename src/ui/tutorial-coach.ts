/**
 * Non-blocking Guided Spotlight Onboarding coach (`tutorial-coach.ts`), modeled on Haul's
 * `tutorial.js`. Renders a `.tut-ring` spotlight + anchored pointer bubble (`pointer-events: none`
 * on backdrop/ring/body; only `Got it` / `Skip tips` buttons accept clicks). Repositioning is
 * rAF-throttled and runs ONLY on step/target/resize/scroll — zero idle reflows.
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import {
  advanceTutorialProgress,
  createTutorialProgress,
  dismissCurrentTutorial,
  resetTutorialProgress,
  selectTutorialPrompt,
  skipAllTutorial,
} from "./tutorial-model";
import type {
  PreferredSide,
  TutorialProgressState,
  TutorialPromptView,
  TutorialTargetId,
} from "./tutorial-model";
import type { UiContext, UiView } from "./view";

const [MARGIN, GAP, PAD, ARROW_EDGE] = [8, 14, 3, 18] as const;

export interface TutorialCoachView extends UiView {
  replay(): void;
  reposition(): void;
  isActive(): boolean;
}

const TARGET_SELECTORS: Readonly<Record<TutorialTargetId, readonly string[]>> = {
  dock_primary: [".dock-primary"],
  dock_row: [".dock-row", ".dock-primary"],
  upgrade_first: [
    ".quick-buy[data-afford='true']",
    "[data-afford='yes'] .upg-card",
    ".quick-buy",
    ".upg-card",
  ],
  tab_skills: [".cur-tab[data-category='skills']", ".bar-btn[data-view='upgrades']"],
  flow_mug: [".flow-mug"],
  header_tokens: [".hdr .tokens"],
  tab_practices: [".cur-tab[data-category='practices']", ".bar-btn[data-view='upgrades']"],
  header_trophy: [".hdr [aria-label*='Career']", ".hdr [aria-label*='Trophies']"],
  dock_offer: [".dock-offer"],
  risk_switch: [".risk", ".bar-btn[data-view='upgrades']"],
};
const SIDE_ORDERS: Readonly<Record<PreferredSide, readonly PreferredSide[]>> = {
  top: ["top", "bottom", "right", "left"],
  bottom: ["bottom", "top", "left", "right"],
  left: ["left", "bottom", "top", "right"],
  right: ["right", "top", "bottom", "left"],
};
const clamp = (v: number, lo: number, hi: number): number =>
  hi < lo ? lo : Math.max(lo, Math.min(hi, v));
const px = (n: number): string => `${String(Math.round(n))}px`;
const isVisible = (node: Element | null): node is HTMLElement => {
  if (!(node instanceof HTMLElement) || !node.isConnected || node.hidden) return false;
  if (node.closest("[hidden]") !== null || node.getClientRects().length === 0) return false;
  const r = node.getBoundingClientRect();
  return r.width >= 2 && r.height >= 2;
};
function resolveTarget(target: TutorialTargetId): HTMLElement | null {
  for (const sel of TARGET_SELECTORS[target]) {
    const found = document.querySelector(sel);
    if (isVisible(found)) return found;
  }
  return null;
}
function pickSide(
  pref: PreferredSide,
  tr: DOMRect,
  bw: number,
  bh: number,
  vw: number,
  vh: number,
): PreferredSide {
  for (const s of SIDE_ORDERS[pref]) {
    if (s === "left" && tr.left - GAP - bw >= MARGIN) return s;
    if (s === "right" && tr.right + GAP + bw <= vw - MARGIN) return s;
    if (s === "top" && tr.top - GAP - bh >= MARGIN) return s;
    if (s === "bottom" && tr.bottom + GAP + bh <= vh - MARGIN) return s;
  }
  return SIDE_ORDERS[pref][0] ?? "top";
}

function placeAround(
  bubble: HTMLElement,
  ring: HTMLElement,
  tr: DOMRect,
  pref: PreferredSide,
  vw: number,
  vh: number,
): void {
  writeHidden(ring, false);
  writeStyle(ring, "left", px(tr.left - PAD));
  writeStyle(ring, "top", px(tr.top - PAD));
  writeStyle(ring, "width", px(tr.width + PAD * 2));
  writeStyle(ring, "height", px(tr.height + PAD * 2));
  const bw = bubble.offsetWidth || 280;
  const bh = bubble.offsetHeight || 64;
  const side = pickSide(pref, tr, bw, bh, vw, vh);
  const tcx = tr.left + tr.width * 0.5;
  const tcy = tr.top + tr.height * 0.5;
  const horiz = side === "left" || side === "right";
  const sideX = side === "left" ? tr.left - GAP - bw : tr.right + GAP;
  const sideY = side === "top" ? tr.top - GAP - bh : tr.bottom + GAP;
  const x = clamp(horiz ? sideX : tcx - bw * 0.5, MARGIN, vw - bw - MARGIN);
  const y = clamp(horiz ? tcy - bh * 0.5 : sideY, MARGIN, vh - bh - MARGIN);
  writeAttr(bubble, "data-side", side);
  writeStyle(bubble, "left", px(x));
  writeStyle(bubble, "top", px(y));
  const axis = horiz ? "--ay" : "--ax";
  const offset = clamp(horiz ? tcy - y : tcx - x, ARROW_EDGE, (horiz ? bh : bw) - ARROW_EDGE);
  writeStyle(bubble, axis, px(offset));
}

function buildOverlayDom(onGotIt: () => void, onSkip: () => void) {
  const root = el("div", "tut");
  const ring = el("div", "tut-ring");
  const arrow = el("span", "tut-arrow");
  const avatar = el("span", "tut-avatar");
  root.hidden = true;
  ring.hidden = true;
  for (const n of [ring, arrow, avatar]) n.setAttribute("aria-hidden", "true");
  avatar.append(icon("quill", "icon-sm"));
  const msg = el("p", "tut-msg");
  msg.setAttribute("role", "status");
  msg.setAttribute("aria-live", "polite");
  const gotItBtn = button("btn btn-sm btn-primary tut-btn tut-next", "Got it");
  gotItBtn.hidden = true;
  const skipBtn = button("btn btn-sm btn-ghost tut-btn tut-skip", "Skip tips");
  gotItBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onGotIt();
  });
  skipBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onSkip();
  });
  const actions = el("div", "tut-actions");
  actions.append(gotItBtn, skipBtn);
  const bubble = el("div", "tut-bubble");
  bubble.append(arrow, avatar, msg, actions);
  root.append(ring, bubble);
  return { root, ring, bubble, msg, gotItBtn };
}

class TutorialCoachController implements TutorialCoachView {
  private readonly dom: ReturnType<typeof buildOverlayDom>;
  readonly element: HTMLDivElement;
  private progress: TutorialProgressState | null = null;
  private lastState: GameState | null = null;
  private activePrompt: TutorialPromptView | null = null;
  private activeTarget: HTMLElement | null = null;
  private spotNode: HTMLElement | null = null;
  private lastKey = "";
  private isHidden = true;
  private reposRaf = 0;

  constructor(private readonly ctx: UiContext) {
    this.dom = buildOverlayDom(
      () => {
        this.dismiss(false);
      },
      () => {
        this.dismiss(true);
      },
    );
    this.element = this.dom.root;
    this.dom.bubble.addEventListener("keydown", this.onBubbleKeyDown);
    window.addEventListener("resize", this.reposition, { passive: true });
    document.addEventListener("scroll", this.onScroll, { capture: true, passive: true });
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.lastState = state;
    this.progress ??= createTutorialProgress(state);
    this.progress = advanceTutorialProgress(this.progress, state, events);
    this.syncDom();
  }
  replay(): void {
    this.progress = resetTutorialProgress();
    this.lastKey = "";
    this.activeTarget = null;
    this.setSpot(null);
    this.syncDom();
  }
  readonly reposition = (): void => {
    if (this.isHidden || this.reposRaf !== 0) return;
    this.reposRaf = window.requestAnimationFrame(() => {
      this.reposRaf = 0;
      this.positionOverlay();
    });
  };
  isActive(): boolean {
    return !this.isHidden;
  }
  destroy(): void {
    if (this.reposRaf !== 0) window.cancelAnimationFrame(this.reposRaf);
    this.dom.bubble.removeEventListener("keydown", this.onBubbleKeyDown);
    window.removeEventListener("resize", this.reposition);
    document.removeEventListener("scroll", this.onScroll, { capture: true });
    this.setSpot(null);
    this.dom.root.remove();
  }
  private readonly onBubbleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      this.dismiss(false);
    }
  };
  private readonly onScroll = (): void => {
    if (!this.isHidden && this.activeTarget !== null) this.reposition();
  };
  private setSpot(node: HTMLElement | null): void {
    if (node === this.spotNode) return;
    this.spotNode?.classList.remove("tut-spot");
    this.spotNode = node;
    this.spotNode?.classList.add("tut-spot");
  }
  private dismiss(skipAll: boolean): void {
    if (this.progress === null) return;
    const returnFocus = this.dom.bubble.contains(document.activeElement);
    const prev = this.activeTarget;
    if (skipAll) {
      if (this.progress.activeTip !== null) {
        this.ctx.dispatch({ type: "DismissTip", tipId: this.progress.activeTip });
      }
      this.progress = skipAllTutorial(this.progress);
    } else {
      const { next, dismissedTipId } = dismissCurrentTutorial(this.progress);
      this.progress = next;
      if (dismissedTipId !== null) this.ctx.dispatch({ type: "DismissTip", tipId: dismissedTipId });
    }
    this.syncDom();
    if (!returnFocus) return;
    const fallback = document.querySelector<HTMLElement>(".dock-primary");
    (prev?.isConnected && prev.tabIndex >= 0 ? prev : fallback)?.focus();
  }
  private hideOverlay(): void {
    if (this.isHidden) return;
    this.isHidden = true;
    writeHidden(this.dom.root, true);
    writeHidden(this.dom.ring, true);
    this.setSpot(null);
    this.activeTarget = null;
    this.activePrompt = null;
  }
  private positionOverlay(): void {
    if (this.isHidden || this.activePrompt === null) return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    if (isVisible(this.activeTarget)) {
      const tr = this.activeTarget.getBoundingClientRect();
      placeAround(this.dom.bubble, this.dom.ring, tr, this.activePrompt.preferredSide, vw, vh);
      return;
    }
    writeHidden(this.dom.ring, true);
    writeAttr(this.dom.bubble, "data-side", "none");
    const bw = this.dom.bubble.offsetWidth || 280;
    writeStyle(this.dom.bubble, "left", px(clamp((vw - bw) * 0.5, MARGIN, vw - bw - MARGIN)));
    writeStyle(this.dom.bubble, "top", px(MARGIN + 56));
  }
  private syncDom(): void {
    const prompt =
      document.querySelector("dialog[open]") === null && this.progress && this.lastState
        ? selectTutorialPrompt(this.progress, this.lastState)
        : null;
    const target = prompt ? resolveTarget(prompt.target) : null;
    if (prompt === null || target === null) {
      this.hideOverlay();
      return;
    }
    const mounted = prompt.key === this.lastKey && !this.isHidden && this.activeTarget?.isConnected;
    if (mounted && !this.activeTarget?.hidden) return;
    this.isHidden = false;
    this.activePrompt = prompt;
    writeHidden(this.dom.root, false);
    if (prompt.key !== this.lastKey) {
      this.lastKey = prompt.key;
      writeClass(this.dom.bubble, "is-tip", prompt.kind === "tip");
      writeClass(this.dom.ring, "is-tip", prompt.kind === "tip");
      writeText(this.dom.msg, prompt.message);
      writeHidden(this.dom.gotItBtn, !prompt.showGotIt);
    }
    this.activeTarget = target;
    this.setSpot(target);
    this.positionOverlay();
  }
}

/** Creates the non-blocking guided spotlight onboarding coach. */
export function createTutorialCoach(ctx: UiContext): TutorialCoachView {
  return new TutorialCoachController(ctx);
}
