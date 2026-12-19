/**
 * Three-Era controller (spec §3.0): writes `data-era` on `.app` every frame (guarded), and plays
 * the live transitions: the 5 s skippable promotion morph, the 2.4 s re-org, and the finale
 * convergence. Stage swapping itself is CSS-only. A tap or key press anywhere in `.app` skips a
 * running morph (input is never blocked). Era lines are read once via a polite live region.
 */
import type { DomainEvent } from "../core/events";
import type { EraKind } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { el, writeAttr, writeText } from "./dom";
import { EraMorph } from "./era-morph";
import { PROMOTED_LINE, REORG_LINE, eraFor, eraTransition } from "./era-model";
import { FinaleConverge } from "./finale-converge";
import type { RenderContext, RenderView } from "./view";

export interface EraControllerOptions {
  /** The `.app` element that carries `data-era`. */
  readonly app: HTMLElement;
  /** The editor region (`section.editor`) the morph and convergence draw inside. */
  readonly editor: () => HTMLElement | null;
  /** Optional sound hook fired when the finale convergence starts. */
  readonly onConverge?: () => void;
}

export class EraController implements RenderView {
  /** Visually hidden polite live region for the era line. */
  readonly element = el("span", "sr-only era-live");
  private readonly morph: EraMorph;
  private readonly converge: FinaleConverge;
  private era: EraKind | null = null;

  constructor(
    private readonly ctx: RenderContext,
    private readonly options: EraControllerOptions,
  ) {
    this.element.setAttribute("role", "status");
    this.element.setAttribute("aria-live", "polite");
    this.morph = new EraMorph(options.app, options.editor);
    this.converge = new FinaleConverge(options.app, options.editor);
    options.app.addEventListener("pointerdown", this.onSkip, { capture: true });
    options.app.addEventListener("keydown", this.onSkip, { capture: true });
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    const prev = this.era;
    const next = eraFor(state);
    const transition = eraTransition(prev, next, events);
    this.era = next;
    writeAttr(this.options.app, "data-era", next);
    if (transition === null) return;
    const reduced = this.ctx.prefs().reducedMotion;
    if (transition === "converge") {
      this.morph.skip();
      this.options.onConverge?.();
      this.converge.play(reduced, prev === "foreman" ? "foreman" : "org");
      return;
    }
    this.morph.play(transition, reduced);
    writeText(this.element, transition === "promote" ? PROMOTED_LINE : REORG_LINE);
  }

  destroy(): void {
    this.options.app.removeEventListener("pointerdown", this.onSkip, { capture: true });
    this.options.app.removeEventListener("keydown", this.onSkip, { capture: true });
    this.morph.destroy();
    this.converge.stop();
    writeAttr(this.options.app, "data-era", null);
    this.element.remove();
  }

  private readonly onSkip = (): void => {
    if (this.morph.isPlaying) this.morph.skip();
  };
}
