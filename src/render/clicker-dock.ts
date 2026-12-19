/**
 * The single-spot Clicker Dock (`div.dock`): one big tactile primary on the left that Space always
 * presses (Prompt → LGTM → Commit & Open PR #N → Merge PR #N …) with the token fuel gauge inside
 * it, the fixed Review key on the right (`Review` → `Review N/M` on R, stepping `ReviewStepLine`
 * without ever swapping sides), the persistent challenge queue chip above the row, and floating
 * `+$` / `+XP` / `-1 ◆` pops. Hold the primary to keep prompting. While an event takeover owns the
 * editor, the whole row becomes that event's action buttons (`dock-takeover.ts`). Guarded writes
 * only; an idle update does no DOM work.
 */
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import { selectAutopilotView, selectQuirkCuesView } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { ComboMeter } from "./combo-meter";
import { shouldIgnoreShortcut, writeHidden } from "./dom";
import { buildDockModel, hasPrRoom } from "./dock-model";
import { buildDockNodes, renderDockModel, renderDockOffer } from "./dock-nodes";
import { DockPops } from "./dock-pops";
import { REVIEW_KEY } from "./dock-review";
import { DockStance } from "./dock-stance";
import type { DockOfferOverride, DockTakeover } from "./dock-takeover";
import type { DockModel } from "./dock-types";
import { canOpenPullRequest } from "./pipeline-status-model";
import type { RenderContext, RenderView } from "./view";

export { popSpecs, popText } from "./dock-pops";

const HOLD_REPEAT_DELAY_MS = 260;
const HOLD_REPEAT_INTERVAL_MS = 160;

/** The dock view; `anchor` is the primary button (the fx canvas sparks from it). */
export interface ClickerDockView extends RenderView {
  readonly anchor: HTMLButtonElement;
}

/** Providers the composition root wires from the ui takeover host. */
export interface ClickerDockOptions {
  readonly takeover?: () => DockTakeover | null;
  readonly offer?: () => DockOfferOverride | null;
}

class ClickerDockController {
  private readonly pops = new DockPops();
  readonly nodes = buildDockNodes(this.pops.element);
  private readonly combo: ComboMeter;
  private readonly stance: DockStance;
  private state: GameState | null = null;
  private model: DockModel | null = null;
  private delayTimer: ReturnType<typeof setTimeout> | undefined;
  private repeatTimer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly ctx: RenderContext,
    private readonly options: ClickerDockOptions,
  ) {
    this.combo = new ComboMeter({
      dock: this.nodes.root,
      chip: this.nodes.streak,
      pop: (text, tone) => {
        this.pops.spawn(text, tone);
      },
      reducedMotion: () => ctx.prefs().reducedMotion,
    });
    this.stance = new DockStance(ctx.dispatch);
    this.nodes.root.prepend(this.combo.element);
    this.nodes.row.insertBefore(this.stance.element, this.pops.element);
    this.bindPrimary();
    this.nodes.secondary.addEventListener("click", () => {
      this.fireSecondary();
    });
    this.nodes.offer.addEventListener("click", () => {
      this.fireOffer();
    });
    document.addEventListener("keydown", this.onKeyDown);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.state = state;
    this.render();
    if (this.model?.primary.intent.kind !== "prompt") this.stopHold();
    this.pops.show(events, selectAutopilotView(state).isRunning);
    this.combo.update(state, events, this.nodes.takeover.isActive);
    writeHidden(this.nodes.primed, !selectQuirkCuesView(state).critPrimed);
  }

  destroy(): void {
    this.stopHold();
    this.pops.destroy();
    this.combo.destroy();
    this.stance.destroy();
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
    renderDockModel(this.nodes, this.model);
    const isFree = !this.nodes.takeover.isActive && this.model.secondary === null;
    this.stance.update(this.state, isFree ? this.model.primary.focus : null);
    renderDockOffer(this.nodes, this.model.offer, this.options.offer?.() ?? null);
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

  /** The fixed right-side Review verb (starts or steps `ReviewStepLine`). */
  private fireSecondary(): void {
    const command = this.model?.secondary?.command;
    if (command) this.dispatch(command);
  }

  /** The queued offer: a minimized takeover (Sprout) reopens first, else the head of the queue. */
  private fireOffer(): void {
    const override = this.options.offer?.() ?? null;
    if (override) {
      override.run();
      return;
    }
    const offer = this.model?.offer;
    if (offer?.isStartable === true) this.dispatch(offer.command);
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

  /** Space = primary (unless a keyboard-focused control should get it); R = Review / next line. */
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
    if (this.model.secondary?.focus === "review" || this.model.secondary?.focus === "reviewing") {
      event.preventDefault();
      this.fireSecondary();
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
