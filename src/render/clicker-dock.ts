/**
 * The single-spot Clicker Dock (`div.dock`): one big primary button that Space always presses
 * (Prompt Code → LGTM → Commit & Open PR #N → Merge PR #N …), the 1-step `AI Review` secondary
 * right beside it (R runs a real timed scan, then dispatches `SkimHunk`), an optional calm offer
 * chip above, a slim desktop IDE shortcut hint bar, and floating `+$` / `+XP` / `-N ◆` pops.
 * Hold the primary to keep prompting. Guarded writes only; an idle update performs zero DOM work.
 */
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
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
import { buildDockModel, hasPrRoom } from "./dock-model";
import type { DockModel } from "./dock-model";
import { DockPops } from "./dock-pops";
import { isScannable, scanDurationMs } from "./dock-review";
import { DockScan } from "./dock-scan";
import { findActiveHunk } from "./hunk-meta";
import { canOpenPullRequest } from "./pipeline-status-model";
import type { RenderContext, RenderView } from "./view";

export { popSpecs, popText } from "./dock-pops";

const HOLD_REPEAT_DELAY_MS = 380;
const HOLD_REPEAT_INTERVAL_MS = 220;

/** The dock view; `anchor` is the primary button (the fx canvas sparks from it). */
export interface ClickerDockView extends RenderView {
  readonly anchor: HTMLButtonElement;
  /** Hunk the AI Review scan is reading right now (the editor marks its card), or null. */
  readonly scanningHunkId: () => string | null;
}

interface DockNodes {
  readonly root: HTMLDivElement;
  readonly offer: HTMLButtonElement;
  readonly primary: HTMLButtonElement;
  readonly label: HTMLSpanElement;
  readonly badge: HTMLSpanElement;
  readonly sub: HTMLSpanElement;
  readonly secondary: HTMLButtonElement;
  readonly secondaryLabel: HTMLSpanElement;
  readonly secondarySub: HTMLSpanElement;
  readonly secondaryKey: HTMLElement;
}

function buildPrimary(): Pick<DockNodes, "primary" | "label" | "badge" | "sub"> {
  const primary = button("dock-primary");
  primary.setAttribute("aria-keyshortcuts", "Space");
  const fill = el("span", "dock-fill");
  fill.setAttribute("aria-hidden", "true");
  const text = el("span", "dock-text");
  const labelRow = el("span", "dock-lbl-row");
  const label = el("span", "dock-lbl");
  const badge = el("span", "dock-badge num");
  badge.hidden = true;
  labelRow.append(label, badge);
  const sub = el("span", "dock-sub");
  text.append(labelRow, sub);
  const kbd = el("kbd", "kbd-hint", "Space");
  kbd.setAttribute("aria-hidden", "true");
  primary.append(fill, text, kbd);
  return { primary, label, badge, sub };
}

function buildSecondary(): Pick<
  DockNodes,
  "secondary" | "secondaryLabel" | "secondarySub" | "secondaryKey"
> {
  const secondary = button("dock-secondary");
  const fill = el("span", "dock-fill");
  fill.setAttribute("aria-hidden", "true");
  const text = el("span", "dock-text");
  const secondaryLabel = el("span", "dock-lbl");
  const secondarySub = el("span", "dock-sub");
  text.append(secondaryLabel, secondarySub);
  const secondaryKey = el("kbd", "kbd-hint");
  secondaryKey.setAttribute("aria-hidden", "true");
  secondary.append(fill, icon("eye", "icon-sm"), text, secondaryKey);
  secondary.hidden = true;
  return { secondary, secondaryLabel, secondarySub, secondaryKey };
}

function buildDesktopHints(): HTMLDivElement {
  const hints = el("div", "dock-hints");
  hints.setAttribute("aria-hidden", "true");
  const items: readonly [string, string][] = [
    ["Space", "Primary action (hold to prompt)"],
    ["R", "AI Review"],
    ["Click line", "Eagle Eye free (+15 XP)"],
  ];
  for (const [keyText, desc] of items) {
    const item = el("span", "dock-hint-item");
    item.append(el("kbd", "dock-hint-kbd", keyText), document.createTextNode(desc));
    hints.append(item);
  }
  return hints;
}

function buildNodes(pops: HTMLElement): DockNodes {
  const root = el("div", "dock");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Actions");
  const offer = button("btn dock-offer");
  offer.hidden = true;
  const row = el("div", "dock-row");
  const main = buildPrimary();
  const side = buildSecondary();
  row.append(main.primary, side.secondary, pops);
  root.append(offer, row, buildDesktopHints());
  return { root, offer, ...main, ...side };
}

function renderModel(nodes: DockNodes, model: DockModel): void {
  const { primary, secondary, offer } = model;
  writeAttr(nodes.primary, "data-focus", primary.focus);
  writeText(nodes.label, primary.label);
  writeHidden(nodes.badge, primary.badge === null);
  writeText(nodes.badge, primary.badge ?? "");
  writeText(nodes.sub, primary.sub);
  writeAttr(nodes.primary, "aria-label", primary.ariaLabel);
  writeAttr(nodes.primary, "aria-disabled", primary.intent.kind === "wait" ? "true" : null);
  writeStyle(nodes.primary, "--p", (primary.progress ?? 0).toFixed(3));
  writeAttr(nodes.primary, "data-progress", primary.progress === null ? null : "true");
  writeHidden(nodes.secondary, secondary === null);
  writeAttr(nodes.secondary, "data-scanning", secondary?.progress != null ? "true" : null);
  writeAttr(nodes.secondary, "aria-disabled", secondary?.disabled ? "true" : null);
  writeStyle(nodes.secondary, "--p", (secondary?.progress ?? 0).toFixed(3));
  if (secondary) {
    writeText(nodes.secondaryLabel, secondary.label);
    writeText(nodes.secondarySub, secondary.sub);
    writeText(nodes.secondaryKey, secondary.key);
    writeAttr(nodes.secondary, "aria-keyshortcuts", secondary.key);
    writeAttr(nodes.secondary, "aria-label", secondary.ariaLabel);
  }
  writeHidden(nodes.offer, offer === null);
  writeText(nodes.offer, offer?.label ?? "");
}

class ClickerDockController {
  private readonly pops = new DockPops();
  readonly nodes = buildNodes(this.pops.element);
  readonly scan = new DockScan((hunkId) => {
    this.finishScan(hunkId);
  });
  private state: GameState | null = null;
  private model: DockModel | null = null;
  private delayTimer: ReturnType<typeof setTimeout> | undefined;
  private repeatTimer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly ctx: RenderContext) {
    this.bindPrimary();
    this.nodes.secondary.addEventListener("click", () => {
      this.fireSecondary();
    });
    this.nodes.offer.addEventListener("click", () => {
      const offer = this.model?.offer;
      if (offer) ctx.dispatch(offer.command);
    });
    document.addEventListener("keydown", this.onKeyDown);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.state = state;
    const scanning = this.scan.hunkId;
    if (scanning !== null && !isScannable(findActiveHunk(state.editor.hunks), scanning)) {
      this.scan.cancel();
    }
    this.render();
    if (this.model?.primary.intent.kind !== "prompt") this.stopHold();
    this.pops.show(events);
  }

  destroy(): void {
    this.stopHold();
    this.scan.cancel();
    this.pops.destroy();
    document.removeEventListener("keydown", this.onKeyDown);
    this.nodes.root.remove();
  }

  private render(): void {
    if (!this.state) return;
    this.model = buildDockModel(this.state, this.scan.snapshot());
    renderModel(this.nodes, this.model);
  }

  /** Presses the primary action; returns true when it was a prompt (so a hold may repeat it). */
  fire(): boolean {
    const intent = this.model?.primary.intent;
    if (!intent || intent.kind === "wait") return false;
    // LGTM mid-scan aborts the scan and ships right away.
    this.scan.cancel();
    if (intent.kind === "prompt") {
      this.dispatch({ type: "Prompt" });
      return true;
    }
    for (const command of intent.commands) this.dispatch(command);
    // The shell re-renders synchronously, so `this.state` is already the post-commit state.
    const next = this.state;
    if (intent.thenOpenPr && next && canOpenPullRequest(next) && hasPrRoom(next)) {
      this.dispatch({ type: "OpenPullRequest" });
    }
    return false;
  }

  private dispatch(command: Command): void {
    this.ctx.dispatch(command);
  }

  /** AI Review: start the timed scan (blocked when out of tokens or already scanning). */
  private fireSecondary(): void {
    const secondary = this.model?.secondary;
    if (!secondary || secondary.disabled || !this.state || this.scan.hunkId !== null) return;
    this.scan.start(secondary.hunkId, scanDurationMs(this.state));
    this.render();
  }

  /** The scan ran its full time: dispatch the skim if that hunk is still the one being judged. */
  private finishScan(hunkId: string): void {
    const state = this.state;
    if (!state || !isScannable(findActiveHunk(state.editor.hunks), hunkId)) return;
    this.dispatch({ type: "SkimHunk", hunkId });
  }

  private bindPrimary(): void {
    const { primary } = this.nodes;
    primary.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      this.stopHold();
      if (!this.fire()) return;
      this.delayTimer = setTimeout(() => {
        this.repeatTimer = setInterval(() => {
          if (this.model?.primary.intent.kind !== "prompt" || !this.fire()) this.stopHold();
        }, HOLD_REPEAT_INTERVAL_MS);
      }, HOLD_REPEAT_DELAY_MS);
    });
    for (const type of ["pointerup", "pointercancel", "pointerleave", "blur"] as const) {
      primary.addEventListener(type, () => {
        this.stopHold();
      });
    }
    // Keyboard activation (Enter / Space on the focused button) arrives as a click with detail 0.
    primary.addEventListener("click", (event) => {
      if (event.detail === 0) this.fire();
    });
  }

  private stopHold(): void {
    clearTimeout(this.delayTimer);
    clearInterval(this.repeatTimer);
    this.delayTimer = undefined;
    this.repeatTimer = undefined;
  }

  /** Space = primary (unless a keyboard-focused control should get it); R = AI Review scan. */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreShortcut(event)) return;
    if (this.nodes.root.closest("[inert]") !== null) return;
    if (event.code === "Space") {
      const target = event.target;
      const isKeyboardFocus =
        target instanceof HTMLButtonElement && target.matches(":focus-visible");
      if (isKeyboardFocus) return;
      event.preventDefault();
      this.fire();
      return;
    }
    const key = this.model?.secondary?.key.toLowerCase();
    if (key !== undefined && event.key.toLowerCase() === key) {
      event.preventDefault();
      this.fireSecondary();
    }
  };
}

/** Creates the Clicker Dock (spec: one fixed thumb spot for every core-loop click). */
export function createClickerDock(ctx: RenderContext): ClickerDockView {
  const controller = new ClickerDockController(ctx);
  return {
    element: controller.nodes.root,
    anchor: controller.nodes.primary,
    scanningHunkId: () => controller.scan.hunkId,
    update: (state, events) => {
      controller.update(state, events);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
