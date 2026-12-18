/**
 * UI-only "Replay the walkthrough" carousel (`guide-walkthrough.ts`) built directly from
 * `FIRST_RUN_HINTS` copy with ZERO core commands dispatched. Shows all 6 guided steps (plus the
 * bonus Flow State tip on step 6), ArrowLeft/Right navigation, and polite step announcements.
 */
import { button, el, icon, writeClass, writeDisabled, writeHidden, writeText } from "./dom";
import {
  FIRST_RUN_HINTS,
  type FirstRunHint,
  type FirstRunHintTarget,
} from "./first-run-hints-model";
import type { SpriteIconId } from "./icon-ids";

export const WALKTHROUGH_STEPS: readonly FirstRunHint[] = FIRST_RUN_HINTS.filter(
  (hint) => hint.step !== null,
);

export const WALKTHROUGH_BONUS: FirstRunHint | null =
  FIRST_RUN_HINTS.find((hint) => hint.step === null) ?? null;

export const WALKTHROUGH_TARGET_ICONS: Readonly<Record<FirstRunHintTarget, SpriteIconId>> = {
  primary: "prompt",
  verdict: "check",
  review: "eye",
  upgrade: "up",
  flow: "bolt",
};

export function clampWalkthroughStep(index: number): number {
  const max = Math.max(0, WALKTHROUGH_STEPS.length - 1);
  return Math.max(0, Math.min(max, index));
}

export function walkthroughHeaderTitle(index: number): string {
  const clamped = clampWalkthroughStep(index);
  return `Walkthrough · ${String(clamped + 1)}/${String(WALKTHROUGH_STEPS.length)}`;
}

export function walkthroughAnnouncement(index: number): string {
  const clamped = clampWalkthroughStep(index);
  const step = WALKTHROUGH_STEPS[clamped];
  const prefix = `Step ${String(clamped + 1)} of ${String(WALKTHROUGH_STEPS.length)}`;
  return step ? `${prefix}: ${step.title}` : prefix;
}

export interface WalkthroughOptions {
  readonly onExit: () => void;
  readonly onTitleChange: (title: string) => void;
  readonly announce?: ((text: string) => void) | undefined;
}

export interface WalkthroughView {
  readonly element: HTMLElement;
  start(): void;
  stop(): void;
  isActive(): boolean;
  destroy(): void;
}

function buildBonusCard(): HTMLElement | null {
  if (!WALKTHROUGH_BONUS) return null;
  const box = el("aside", "guide-walk-bonus");
  const ico = icon(WALKTHROUGH_TARGET_ICONS[WALKTHROUGH_BONUS.target], "icon-sm");
  const txt = el("div", "guide-walk-bonus-txt");
  txt.append(
    el("span", "guide-walk-kicker", `Bonus · ${WALKTHROUGH_BONUS.title}`),
    el("p", "guide-walk-bonus-body", WALKTHROUGH_BONUS.caption),
  );
  box.append(ico, txt);
  box.hidden = true;
  return box;
}

function buildControls(onBack: () => void, onNext: () => void) {
  const row = el("div", "guide-walk-nav");
  const backBtn = button("btn btn-sm", "Back");
  backBtn.addEventListener("click", onBack);
  const dotsWrap = el("div", "guide-walk-dots");
  dotsWrap.setAttribute("aria-hidden", "true");
  const dots = WALKTHROUGH_STEPS.map(() => {
    const dot = el("span", "guide-walk-dot");
    dotsWrap.append(dot);
    return dot;
  });
  const nextBtn = button("tactile-btn", "Next");
  nextBtn.addEventListener("click", onNext);
  row.append(backBtn, dotsWrap, nextBtn);
  return { row, backBtn, dots, nextBtn };
}

class WalkthroughController implements WalkthroughView {
  readonly element = el("section", "guide-walk");
  private readonly art = el("div", "guide-walk-art");
  private readonly kicker = el("span", "guide-walk-kicker");
  private readonly title = el("h3", "guide-walk-title");
  private readonly caption = el("p", "guide-walk-caption");
  private readonly live = el("p", "sr-only");
  private readonly bonus = buildBonusCard();
  private readonly controls: ReturnType<typeof buildControls>;
  private index = 0;
  private active = false;

  constructor(private readonly options: WalkthroughOptions) {
    this.element.hidden = true;
    this.live.setAttribute("aria-live", "polite");
    const card = el("div", "guide-walk-card");
    card.append(this.art, this.kicker, this.title, this.caption, this.live);
    this.controls = buildControls(
      () => {
        this.step(-1);
      },
      () => {
        this.advance();
      },
    );
    this.element.append(card);
    if (this.bonus) this.element.append(this.bonus);
    this.element.append(this.controls.row);
    this.element.addEventListener("keydown", this.onKeyDown);
  }

  start(): void {
    this.active = true;
    this.index = 0;
    writeHidden(this.element, false);
    this.render();
    this.controls.nextBtn.focus();
  }

  stop(): void {
    this.active = false;
    writeHidden(this.element, true);
  }

  isActive(): boolean {
    return this.active;
  }

  destroy(): void {
    this.element.removeEventListener("keydown", this.onKeyDown);
    this.element.remove();
  }

  private step(delta: number): void {
    const next = clampWalkthroughStep(this.index + delta);
    if (next === this.index) return;
    this.index = next;
    this.render();
  }

  private advance(): void {
    if (this.index >= WALKTHROUGH_STEPS.length - 1) {
      this.stop();
      this.options.onExit();
      return;
    }
    this.step(1);
  }

  private render(): void {
    const step = WALKTHROUGH_STEPS[this.index];
    if (!step) return;
    const isLast = this.index >= WALKTHROUGH_STEPS.length - 1;
    this.art.replaceChildren(icon(WALKTHROUGH_TARGET_ICONS[step.target]));
    writeText(this.kicker, step.kicker);
    writeText(this.title, step.title);
    writeText(this.caption, step.caption);
    const spoken = walkthroughAnnouncement(this.index);
    writeText(this.live, spoken);
    this.options.announce?.(spoken);
    this.options.onTitleChange(walkthroughHeaderTitle(this.index));
    writeDisabled(this.controls.backBtn, this.index === 0);
    writeText(this.controls.nextBtn, isLast ? "Got it" : "Next");
    if (this.bonus) writeHidden(this.bonus, !isLast);
    this.controls.dots.forEach((dot, i) => {
      writeClass(dot, "is-on", i === this.index);
    });
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.active) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      this.advance();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      this.step(-1);
    }
  };
}

/** Creates the UI-only walkthrough replay carousel. */
export function createWalkthrough(options: WalkthroughOptions): WalkthroughView {
  return new WalkthroughController(options);
}
