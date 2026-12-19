/**
 * Vibe Check view (spec §2.1): the `⚄ Vibe ×3` CTA in the conveyor's out-of-flow action slot (with a
 * three-segment win / warn / fire odds bar) and the reveal reel `div.vibe-reel` laid over the
 * conveyor row. `VibeCheckStarted` spins the shared decelerating reel; `VibeCheckRevealed` lands it
 * and holds the caption for 1.5 s. `V` is the keyboard shortcut. Guarded writes only.
 */
import type { DomainEvent } from "../core/events";
import { selectVibeCheckView } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import type { VibeOutcome } from "../core/state";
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
import { playReel, reelFrames } from "./reel-frames";
import {
  VIBE_FACES,
  buildVibeCta,
  rollingText,
  vibeFace,
  vibePayoutText,
} from "./vibe-check-model";
import type { VibeCtaModel, VibeFace } from "./vibe-check-model";
import type { Dispatch } from "./view";

const HOLD_MS = 1500;
const VIBE_KEY = "v";

export class VibeCheckView {
  readonly cta = button("tactile-btn tactile-sm vibe-cta");
  readonly reel = el("div", "vibe-reel");
  private readonly ctaShort = el("span", "vibe-cta-short");
  private readonly ctaLong = el("span", "vibe-cta-long");
  private readonly segments = new Map<VibeOutcome, HTMLElement>();
  private readonly faceIcon = icon("check", "icon-sm");
  private readonly faceWord = el("span", "vibe-face-word");
  private readonly payout = el("span", "vibe-face-mult num");
  private readonly caption = el("span", "vibe-caption");
  private model: VibeCtaModel | null = null;
  private cancelReel: () => void = () => undefined;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly dispatch: Dispatch,
    private readonly reducedMotion: () => boolean,
  ) {
    const bar = el("span", "vibe-odds");
    bar.setAttribute("aria-hidden", "true");
    for (const face of VIBE_FACES) {
      const seg = el("i", "vibe-seg");
      seg.dataset["outcome"] = face.outcome;
      this.segments.set(face.outcome, seg);
      bar.append(seg);
    }
    const label = el("span", "vibe-cta-lbl");
    label.append(icon("dice", "icon-xs"), this.ctaShort, this.ctaLong);
    this.cta.append(label, bar);
    this.cta.hidden = true;
    this.cta.setAttribute("aria-keyshortcuts", "V");
    this.cta.addEventListener("click", () => {
      this.fire();
    });
    const face = el("span", "vibe-face");
    face.append(this.faceIcon, this.faceWord, this.payout);
    this.reel.append(face, this.caption);
    this.reel.setAttribute("aria-hidden", "true");
    this.reel.hidden = true;
    document.addEventListener("keydown", this.onKeyDown);
  }

  /** `hasFixCta`: a bounced PR's Fix / Retry outranks the gamble. */
  update(state: GameState, events: readonly DomainEvent[], hasFixCta: boolean): void {
    const view = selectVibeCheckView(state);
    this.model = buildVibeCta(view, hasFixCta);
    this.renderCta(this.model);
    for (const event of events) {
      if (event.type === "VibeCheckStarted") this.spin(rollingText(view));
      if (event.type === "VibeCheckRevealed")
        this.land(event.outcome, event.multiplier, event.caption);
    }
  }

  destroy(): void {
    this.cancelReel();
    clearTimeout(this.holdTimer);
    document.removeEventListener("keydown", this.onKeyDown);
  }

  private renderCta(model: VibeCtaModel | null): void {
    writeHidden(this.cta, model === null);
    if (model === null) return;
    writeText(this.ctaShort, model.short);
    writeText(this.ctaLong, model.long);
    writeAttr(this.cta, "aria-label", model.ariaLabel);
    for (const segment of model.segments) {
      const node = this.segments.get(segment.outcome);
      if (node) writeStyle(node, "--w", segment.widthPct);
    }
  }

  private fire(): void {
    if (this.model) this.dispatch({ type: "StartVibeCheck", prId: this.model.prId });
  }

  private showFace(face: VibeFace, isLanding: boolean): void {
    const use = this.faceIcon.querySelector("use");
    if (use) writeAttr(use, "href", `#i-${face.iconId}`);
    writeText(this.faceWord, face.word);
    writeAttr(this.reel, "data-outcome", isLanding ? face.outcome : null);
  }

  private spin(rolling: string): void {
    this.cancelReel();
    clearTimeout(this.holdTimer);
    writeHidden(this.reel, false);
    writeAttr(this.reel, "data-phase", "rolling");
    writeText(this.payout, "");
    writeText(this.caption, "");
    if (this.reducedMotion()) {
      writeText(this.faceWord, rolling);
      return;
    }
    // Core reveals at 1.2 s, exactly when the cadence ends; `VibeCheckRevealed` lands the real face.
    this.cancelReel = playReel(reelFrames(VIBE_FACES, vibeFace("win")), (face) => {
      this.showFace(face, false);
    });
  }

  private land(outcome: VibeOutcome, multiplier: number, caption: string): void {
    this.cancelReel();
    writeHidden(this.reel, false);
    writeAttr(this.reel, "data-phase", "landed");
    this.showFace(vibeFace(outcome), true);
    writeText(this.payout, vibePayoutText(multiplier));
    writeText(this.caption, caption);
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => {
      writeHidden(this.reel, true);
      writeAttr(this.reel, "data-phase", null);
    }, HOLD_MS);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreShortcut(event)) return;
    if (event.key.toLowerCase() !== VIBE_KEY || this.model === null) return;
    if (this.cta.closest("[inert]") !== null) return;
    event.preventDefault();
    this.fire();
  };
}
