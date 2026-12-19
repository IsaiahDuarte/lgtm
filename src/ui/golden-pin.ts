/**
 * Pinned Golden Prompt (`section.golden-pin`, `.app` grid row `golden`, spec §1.5): a dedicated row
 * right above the thumb, so DMs and challenges in the notice slot no longer pre-empt it.
 * - Drifting (claimable): one full-width `tactile-gold` button (the region's one gold fill) with the
 *   payoff line, a mono countdown and a draining bar. `G` claims it.
 * - Active (burst running): a non-pressable gold-wash status bar `5× SPEED · 0:07 left`.
 * Hidden whenever no Golden Prompt is live, so Act 1 second 0 adds nothing. Guarded writes only.
 */
import { EVENTS_TUNING } from "../core/content/events";
import type { GoldenPromptState } from "../core/domain-types";
import type { GameState } from "../core/state";
import {
  button,
  el,
  icon,
  shouldIgnoreShortcut,
  writeAttr,
  writeHidden,
  writeStyle,
  writeText,
} from "./dom";
import { formatCountdown } from "./format";
import { goldenClaimLabel, liveGolden } from "./notice-model";
import type { UiContext, UiView } from "./view";

/** Payoff line under the eyebrow: `5× speed · 10s burst`. */
export function goldenPayoffText(golden: GoldenPromptState): string {
  const burst = Math.round(EVENTS_TUNING.goldenPrompt.activeDurationSec);
  return `${String(golden.speedMultiplier)}× speed · ${String(burst)}s burst`;
}

/** Status line while the burst runs: `5× speed · 0:07 left` (CSS uppercases it). */
export function goldenStatusText(golden: GoldenPromptState): string {
  return `${String(golden.speedMultiplier)}× speed · ${formatCountdown(golden.remainingSec)} left`;
}

/** Drain ratio; reduced motion steps once per whole second instead of every frame. */
export function goldenDrainRatio(golden: GoldenPromptState, reducedMotion: boolean): number {
  if (golden.durationSec <= 0) return 0;
  const remaining = reducedMotion ? Math.ceil(golden.remainingSec) : golden.remainingSec;
  return Math.min(1, Math.max(0, remaining / golden.durationSec));
}

interface PinNodes {
  readonly root: HTMLElement;
  readonly claim: HTMLButtonElement;
  readonly payoff: HTMLSpanElement;
  readonly timer: HTMLSpanElement;
  readonly claimDrain: HTMLElement;
  readonly status: HTMLDivElement;
  readonly statusText: HTMLSpanElement;
  readonly statusDrain: HTMLElement;
}

function buildDrain(): HTMLElement {
  const drain = el("i", "golden-pin-drain");
  drain.setAttribute("aria-hidden", "true");
  return drain;
}

function buildClaim(): Pick<PinNodes, "claim" | "payoff" | "timer" | "claimDrain"> {
  const claim = button("tactile-btn tactile-gold golden-pin-claim");
  claim.setAttribute("aria-keyshortcuts", "G");
  const txt = el("span", "golden-pin-txt");
  const payoff = el("span", "golden-pin-payoff num");
  txt.append(el("span", "golden-pin-eyebrow", "Golden Prompt"), payoff);
  const timer = el("span", "golden-pin-timer num");
  const cta = el("span", "golden-pin-cta", "Claim");
  cta.append(el("kbd", "golden-pin-kbd", "G"));
  const claimDrain = buildDrain();
  claim.append(icon("golden-prompt", "golden-pin-icon"), txt, timer, cta, claimDrain);
  return { claim, payoff, timer, claimDrain };
}

function buildPin(): PinNodes {
  const root = el("section", "golden-pin");
  root.setAttribute("aria-label", "Golden Prompt");
  root.hidden = true;
  const status = el("div", "golden-pin-status");
  status.setAttribute("role", "status");
  const statusText = el("span", "golden-pin-status-txt num");
  const statusDrain = buildDrain();
  status.append(icon("golden-prompt", "golden-pin-icon"), statusText, statusDrain);
  const claimParts = buildClaim();
  root.append(claimParts.claim, status);
  return { root, status, statusText, statusDrain, ...claimParts };
}

function renderGolden(nodes: PinNodes, golden: GoldenPromptState, reducedMotion: boolean): void {
  const isActive = golden.phase === "active";
  const drainRatio = goldenDrainRatio(golden, reducedMotion).toFixed(3);
  writeAttr(nodes.root, "data-phase", golden.phase);
  writeHidden(nodes.claim, isActive);
  writeHidden(nodes.status, !isActive);
  writeStyle(isActive ? nodes.statusDrain : nodes.claimDrain, "--p", drainRatio);
  if (isActive) {
    writeText(nodes.statusText, goldenStatusText(golden));
    return;
  }
  writeText(nodes.payoff, goldenPayoffText(golden));
  writeText(nodes.timer, formatCountdown(golden.remainingSec));
  writeAttr(nodes.claim, "aria-label", goldenClaimLabel(golden));
}

/** Creates the pinned Golden Prompt row; mount `element` in `.app` (it sets `grid-area: golden`). */
export function createGoldenPin(ctx: UiContext): UiView {
  const nodes = buildPin();
  let isClaimable = false;
  const claim = (): void => {
    if (isClaimable) ctx.dispatch({ type: "TapGoldenPrompt" });
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key.toLowerCase() !== "g" || !isClaimable || shouldIgnoreShortcut(event)) return;
    if (nodes.root.closest("[inert]") !== null) return;
    event.preventDefault();
    claim();
  };
  nodes.claim.addEventListener("click", claim);
  document.addEventListener("keydown", onKeyDown);
  return {
    element: nodes.root,
    update(state: GameState) {
      const golden = liveGolden(state);
      isClaimable = golden?.phase === "drifting";
      writeHidden(nodes.root, golden === null);
      if (golden !== null) renderGolden(nodes, golden, ctx.prefs().reducedMotion);
    },
    destroy() {
      document.removeEventListener("keydown", onKeyDown);
      nodes.root.remove();
    },
  };
}
