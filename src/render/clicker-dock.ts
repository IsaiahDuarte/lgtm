/**
 * The single-spot Clicker Dock (`div.dock`): one big tactile-approve primary that Space always
 * presses (Prompt → LGTM → Commit & Open PR #N → Merge PR #N …) with the token fuel gauge inside
 * it, the single `Review +XP` verb beside LGTM (R dispatches `StartReviewHunk`; while reviewing, R
 * and Space both mean `Looks clean`), an optional calm offer chip, and floating `+$` / `+XP` pops.
 * Hold the primary to keep prompting. While an event takeover owns the editor, the whole row becomes
 * that event's action buttons (`dock-takeover.ts`). Guarded writes only; an idle update does no DOM work.
 */
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import {
  button,
  el,
  shouldIgnoreShortcut,
  writeAttr,
  writeHidden,
  writeStyle,
  writeText,
} from "./dom";
import { createFuelGauge } from "./dock-fuel-view";
import type { FuelGaugeView } from "./dock-fuel-view";
import { buildDockModel, hasPrRoom } from "./dock-model";
import { REVIEW_KEY } from "./dock-review";
import type { DockModel } from "./dock-model";
import { DockTakeoverRow } from "./dock-takeover";
import type { DockOfferOverride, DockTakeover } from "./dock-takeover";
import { DockPops } from "./dock-pops";
import { canOpenPullRequest } from "./pipeline-status-model";
import type { RenderContext, RenderView } from "./view";

export { popSpecs, popText } from "./dock-pops";

const HOLD_REPEAT_DELAY_MS = 380;
const HOLD_REPEAT_INTERVAL_MS = 220;

/** The dock view; `anchor` is the primary button (the fx canvas sparks from it). */
export interface ClickerDockView extends RenderView {
  readonly anchor: HTMLButtonElement;
}

/** Providers the composition root wires from the ui takeover host. */
export interface ClickerDockOptions {
  readonly takeover?: () => DockTakeover | null;
  readonly offer?: () => DockOfferOverride | null;
}

interface DockNodes {
  readonly root: HTMLDivElement;
  readonly row: HTMLDivElement;
  readonly takeover: DockTakeoverRow;
  readonly offer: HTMLButtonElement;
  readonly hint: HTMLParagraphElement;
  readonly primary: HTMLButtonElement;
  readonly label: HTMLSpanElement;
  readonly reward: HTMLSpanElement;
  readonly sub: HTMLSpanElement;
  readonly fuel: FuelGaugeView;
  readonly secondary: HTMLButtonElement;
  readonly secondaryLabel: HTMLSpanElement;
  readonly secondaryReward: HTMLSpanElement;
}

function hiddenKbd(text: string): HTMLElement {
  const kbd = el("kbd", "kbd-hint", text);
  kbd.setAttribute("aria-hidden", "true");
  return kbd;
}

function buildPrimary(): Pick<DockNodes, "primary" | "label" | "reward" | "sub" | "fuel"> {
  const primary = button("tactile-btn tactile-approve dock-primary");
  primary.setAttribute("aria-keyshortcuts", "Space");
  const fill = el("span", "dock-fill");
  fill.setAttribute("aria-hidden", "true");
  const text = el("span", "dock-text");
  const labelRow = el("span", "dock-lbl-row");
  const label = el("span", "dock-lbl");
  const reward = el("span", "dock-reward num");
  reward.hidden = true;
  labelRow.append(label, reward);
  const sub = el("span", "dock-sub");
  const fuel = createFuelGauge();
  text.append(labelRow, sub, fuel.element);
  primary.append(fill, text, hiddenKbd("Space"));
  return { primary, label, reward, sub, fuel };
}

function buildSecondary(): Pick<DockNodes, "secondary" | "secondaryLabel" | "secondaryReward"> {
  const secondary = button("tactile-btn dock-secondary");
  secondary.setAttribute("aria-keyshortcuts", REVIEW_KEY);
  const labelRow = el("span", "dock-lbl-row");
  const secondaryLabel = el("span", "dock-lbl");
  const secondaryReward = el("span", "dock-reward num");
  labelRow.append(secondaryLabel, secondaryReward);
  secondary.append(labelRow, hiddenKbd(REVIEW_KEY));
  secondary.hidden = true;
  return { secondary, secondaryLabel, secondaryReward };
}

function buildNodes(pops: HTMLElement): DockNodes {
  const root = el("div", "dock");
  const offer = button("tactile-btn tactile-sm dock-offer");
  offer.hidden = true;
  const hint = el("p", "dock-hint");
  hint.hidden = true;
  const row = el("div", "dock-row");
  const main = buildPrimary();
  const side = buildSecondary();
  row.append(main.primary, side.secondary, pops);
  const takeover = new DockTakeoverRow();
  root.append(offer, hint, row, takeover.element);
  return { root, row, takeover, offer, hint, ...main, ...side };
}

function renderOffer(nodes: DockNodes, model: DockModel, override: DockOfferOverride | null): void {
  const label = override?.label ?? model.offer?.label ?? null;
  writeHidden(nodes.offer, label === null || nodes.takeover.isActive);
  writeText(nodes.offer, label ?? "");
}

function renderModel(nodes: DockNodes, model: DockModel): void {
  const { primary, secondary, hint } = model;
  writeAttr(nodes.primary, "data-focus", primary.focus);
  writeText(nodes.label, primary.label);
  writeHidden(nodes.reward, primary.reward === null);
  writeText(nodes.reward, primary.reward ?? "");
  writeHidden(nodes.sub, primary.sub === "");
  writeText(nodes.sub, primary.sub);
  nodes.fuel.update(primary.fuel);
  writeAttr(nodes.primary, "aria-label", primary.ariaLabel);
  writeAttr(nodes.primary, "aria-disabled", primary.intent.kind === "wait" ? "true" : null);
  writeAttr(nodes.primary, "aria-keyshortcuts", hint === null ? "Space" : `Space ${REVIEW_KEY}`);
  writeStyle(nodes.primary, "--p", (primary.progress ?? 0).toFixed(3));
  writeAttr(nodes.primary, "data-progress", primary.progress === null ? null : "true");
  writeHidden(nodes.secondary, secondary === null);
  writeHidden(nodes.hint, hint === null || nodes.takeover.isActive);
  writeText(nodes.hint, hint ?? "");
  if (secondary) {
    writeText(nodes.secondaryLabel, secondary.label);
    writeText(nodes.secondaryReward, secondary.reward);
    writeAttr(nodes.secondary, "aria-label", secondary.ariaLabel);
  }
}

class ClickerDockController {
  private readonly pops = new DockPops();
  readonly nodes = buildNodes(this.pops.element);
  private state: GameState | null = null;
  private model: DockModel | null = null;
  private delayTimer: ReturnType<typeof setTimeout> | undefined;
  private repeatTimer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly ctx: RenderContext,
    private readonly options: ClickerDockOptions,
  ) {
    this.bindPrimary();
    this.nodes.secondary.addEventListener("click", () => {
      this.fireSecondary();
    });
    this.nodes.offer.addEventListener("click", () => {
      const override = options.offer?.() ?? null;
      if (override) override.run();
      else if (this.model?.offer) ctx.dispatch(this.model.offer.command);
    });
    document.addEventListener("keydown", this.onKeyDown);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.state = state;
    this.render();
    if (this.model?.primary.intent.kind !== "prompt") this.stopHold();
    this.pops.show(events);
  }

  destroy(): void {
    this.stopHold();
    this.pops.destroy();
    document.removeEventListener("keydown", this.onKeyDown);
    this.nodes.root.remove();
  }

  private render(): void {
    if (!this.state) return;
    const isTakeover = this.nodes.takeover.isActive;
    this.nodes.takeover.sync(this.options.takeover?.() ?? null);
    if (this.nodes.takeover.isActive && !isTakeover) this.stopHold();
    writeHidden(this.nodes.row, this.nodes.takeover.isActive);
    this.model = buildDockModel(this.state);
    renderModel(this.nodes, this.model);
    renderOffer(this.nodes, this.model, this.options.offer?.() ?? null);
  }

  /** Presses the primary action; returns true when it was a prompt (so a hold may repeat it). */
  fire(): boolean {
    if (this.nodes.takeover.isActive) return false;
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

  /** Review: start a player review of the pending hunk (lines become tappable). */
  private fireSecondary(): void {
    const secondary = this.model?.secondary;
    if (secondary) this.dispatch(secondary.command);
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

  /** Space = primary (unless a keyboard-focused control should get it); R = Review / Looks clean. */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreShortcut(event)) return;
    if (this.nodes.root.closest("[inert]") !== null) return;
    const target = event.target;
    const isKeyboardFocus = target instanceof HTMLButtonElement && target.matches(":focus-visible");
    if (event.code === "Space" && isKeyboardFocus) return;
    if (this.nodes.takeover.isActive) {
      this.nodes.takeover.pressKey(event);
      return;
    }
    if (event.code === "Space") {
      event.preventDefault();
      this.fire();
      return;
    }
    if (event.key.toLowerCase() !== REVIEW_KEY.toLowerCase() || !this.model) return;
    if (this.model.secondary) {
      event.preventDefault();
      this.fireSecondary();
    } else if (this.model.primary.focus === "reviewing") {
      event.preventDefault();
      this.fire();
    }
  };
}

/** Creates the Clicker Dock (spec: one fixed thumb spot for every core-loop click). */
export function createClickerDock(
  ctx: RenderContext,
  options: ClickerDockOptions = {},
): ClickerDockView {
  const controller = new ClickerDockController(ctx, options);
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
