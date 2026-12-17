/**
 * The single-spot Clicker Dock (`div.dock`): one big primary button that Space always presses
 * (Prompt Code → LGTM → Commit & Open PR → Merge PR …), the Review / Auto-scan secondary right beside
 * it, an optional calm offer chip above, and floating `+$` / `+XP` pops on every paid click.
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
import { compactDollars } from "./objective-model";
import { canOpenPullRequest } from "./pipeline-status-model";
import type { RenderContext, RenderView } from "./view";

const HOLD_REPEAT_DELAY_MS = 380;
const HOLD_REPEAT_INTERVAL_MS = 220;
const POP_LIFETIME_MS = 900;
const MAX_LIVE_POPS = 5;
const POP_LANES = 3;

/** The dock view; `anchor` is the primary button (the fx canvas sparks from it). */
export interface ClickerDockView extends RenderView {
  readonly anchor: HTMLButtonElement;
}

interface DockNodes {
  readonly root: HTMLDivElement;
  readonly offer: HTMLButtonElement;
  readonly primary: HTMLButtonElement;
  readonly label: HTMLSpanElement;
  readonly sub: HTMLSpanElement;
  readonly secondary: HTMLButtonElement;
  readonly secondaryLabel: HTMLSpanElement;
  readonly secondarySub: HTMLSpanElement;
  readonly secondaryKey: HTMLElement;
  readonly pops: HTMLDivElement;
}

function buildPrimary(): Pick<DockNodes, "primary" | "label" | "sub"> {
  const primary = button("dock-primary");
  primary.setAttribute("aria-keyshortcuts", "Space");
  const fill = el("span", "dock-fill");
  fill.setAttribute("aria-hidden", "true");
  const text = el("span", "dock-text");
  const label = el("span", "dock-lbl");
  const sub = el("span", "dock-sub");
  text.append(label, sub);
  const kbd = el("kbd", "kbd-hint", "Space");
  kbd.setAttribute("aria-hidden", "true");
  primary.append(fill, text, kbd);
  return { primary, label, sub };
}

function buildSecondary(): Pick<
  DockNodes,
  "secondary" | "secondaryLabel" | "secondarySub" | "secondaryKey"
> {
  const secondary = button("dock-secondary");
  const text = el("span", "dock-text");
  const secondaryLabel = el("span", "dock-lbl");
  const secondarySub = el("span", "dock-sub");
  text.append(secondaryLabel, secondarySub);
  const secondaryKey = el("kbd", "kbd-hint");
  secondaryKey.setAttribute("aria-hidden", "true");
  secondary.append(icon("eye", "icon-sm"), text, secondaryKey);
  secondary.hidden = true;
  return { secondary, secondaryLabel, secondarySub, secondaryKey };
}

function buildNodes(): DockNodes {
  const root = el("div", "dock");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Actions");
  const offer = button("btn dock-offer");
  offer.hidden = true;
  const row = el("div", "dock-row");
  const main = buildPrimary();
  const side = buildSecondary();
  const pops = el("div", "dock-pops");
  pops.setAttribute("aria-hidden", "true");
  row.append(main.primary, side.secondary, pops);
  root.append(offer, row);
  return { root, offer, ...main, ...side, pops };
}

function renderModel(nodes: DockNodes, model: DockModel): void {
  const { primary, secondary, offer } = model;
  writeAttr(nodes.primary, "data-focus", primary.focus);
  writeText(nodes.label, primary.label);
  writeText(nodes.sub, primary.sub);
  writeAttr(nodes.primary, "aria-label", primary.ariaLabel);
  writeAttr(nodes.primary, "aria-disabled", primary.intent.kind === "wait" ? "true" : null);
  writeStyle(nodes.primary, "--p", (primary.progress ?? 0).toFixed(3));
  writeAttr(nodes.primary, "data-progress", primary.progress === null ? null : "true");
  writeHidden(nodes.secondary, secondary === null);
  if (secondary) {
    writeText(nodes.secondaryLabel, secondary.label);
    writeText(nodes.secondarySub, secondary.sub);
    writeText(nodes.secondaryKey, secondary.key);
    writeAttr(nodes.secondary, "aria-keyshortcuts", secondary.key);
    writeAttr(nodes.secondary, "aria-label", `${secondary.label}. ${secondary.sub}`);
  }
  writeHidden(nodes.offer, offer === null);
  writeText(nodes.offer, offer?.label ?? "");
}

/** Text of the floating reward pop for an event, or null when the event pays nothing visible. */
export function popText(event: DomainEvent): string | null {
  if (event.type === "HunkAccepted" && event.bountyDollars > 0) {
    return `+${compactDollars(event.bountyDollars)}`;
  }
  if ((event.type === "BugCaught" || event.type === "ReviewCompletedClean") && event.xpEarned > 0) {
    return `+${String(Math.round(event.xpEarned))} XP`;
  }
  return null;
}

class ClickerDockController {
  readonly nodes = buildNodes();
  private state: GameState | null = null;
  private model: DockModel | null = null;
  private popCount = 0;
  private delayTimer: ReturnType<typeof setTimeout> | undefined;
  private repeatTimer: ReturnType<typeof setInterval> | undefined;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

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
    this.model = buildDockModel(state);
    if (this.model.primary.intent.kind !== "prompt") this.stopHold();
    renderModel(this.nodes, this.model);
    for (const event of events) {
      const text = popText(event);
      if (text !== null) this.spawnPop(text, event.type === "HunkAccepted" ? "cash" : "xp");
    }
  }

  destroy(): void {
    this.stopHold();
    for (const timer of this.timers) clearTimeout(timer);
    document.removeEventListener("keydown", this.onKeyDown);
    this.nodes.root.remove();
  }

  /** Presses the primary action; returns true when it was a prompt (so a hold may repeat it). */
  fire(): boolean {
    const intent = this.model?.primary.intent;
    if (!intent || intent.kind === "wait") return false;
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

  private fireSecondary(): void {
    const secondary = this.model?.secondary;
    if (!secondary) return;
    const { hunkId } = secondary;
    this.dispatch(
      secondary.kind === "review"
        ? { type: "StartReviewHunk", hunkId }
        : { type: "SkimHunk", hunkId },
    );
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

  /** Space = primary (unless a keyboard-focused control should get it); R / S = secondary. */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreShortcut(event)) return;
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

  private spawnPop(text: string, tone: "cash" | "xp"): void {
    if (this.nodes.pops.childElementCount >= MAX_LIVE_POPS)
      this.nodes.pops.firstElementChild?.remove();
    const pop = el("span", `dock-pop is-${tone}`, text);
    writeStyle(pop, "--lane", String(this.popCount % POP_LANES));
    this.popCount += 1;
    this.nodes.pops.append(pop);
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      pop.remove();
    }, POP_LIFETIME_MS);
    this.timers.add(timer);
  }
}

/** Creates the Clicker Dock (spec: one fixed thumb spot for every core-loop click). */
export function createClickerDock(ctx: RenderContext): ClickerDockView {
  const controller = new ClickerDockController(ctx);
  return {
    element: controller.nodes.root,
    anchor: controller.nodes.primary,
    update: (state, events) => {
      controller.update(state, events);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
