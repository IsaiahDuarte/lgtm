/**
 * Ship Streak combo meter (spec §1.2): a zero-layout rail on the dock's top edge
 * (`div.combo-rail > i.combo-rail-fill`) plus tier paint on the existing `.dock-streak` chip.
 * Tier-ups bump the chip once and stamp a `COMBO ×3` pop; a break drains the rail in
 * `--combo-break`, flashes a struck `✗ ×2.4` for 900 ms, then hides until the combo is back.
 * Guarded writes only, so an unchanged combo costs zero DOM mutations.
 */
import type { DomainEvent } from "../core/events";
import { selectComboView } from "../core/selectors/v6-selectors";
import type { ComboTier } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { el, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { comboLostText, comboPaint, comboTierUpText, isTierUp } from "./combo-model";
import type { DockPopTone } from "./quirk-cues";

const BREAK_MS = 900;
const BUMP_MS = 160;

export interface ComboMeterHost {
  /** `div.dock` (gets `data-combo`, `data-broken`). */
  readonly dock: HTMLElement;
  /** The primary key's `span.dock-streak` chip. */
  readonly chip: HTMLElement;
  readonly pop: (text: string, tone: DockPopTone) => void;
  readonly reducedMotion: () => boolean;
}

export class ComboMeter {
  readonly element = el("div", "combo-rail");
  private readonly fill = el("i", "combo-rail-fill");
  private readonly lost = el("span", "combo-lost num");
  private lastTier: ComboTier = 0;
  private lastMult = 1;
  private breakTimer: ReturnType<typeof setTimeout> | undefined;
  private bumpTimer: ReturnType<typeof setTimeout> | undefined;
  private isBroken = false;
  /** False until the first frame, so a loaded save at ×3 doesn't stamp a tier-up. */
  private hasFrame = false;

  constructor(private readonly host: ComboMeterHost) {
    this.element.setAttribute("aria-hidden", "true");
    this.element.hidden = true;
    this.lost.hidden = true;
    this.element.append(this.fill, this.lost);
  }

  update(state: GameState, events: readonly DomainEvent[], isTakeoverActive = false): void {
    const combo = selectComboView(state);
    const paint = comboPaint(combo);
    const broke = events.some((event) => event.type === "ComboChanged" && event.broken);
    if (broke && this.lastMult > 1) this.startBreak(this.lastMult);
    const rose = this.hasFrame && isTierUp(this.lastTier, combo.tier);
    if (rose && combo.visible) this.tierUp(combo.tier, combo.mult);
    this.hasFrame = true;
    this.lastTier = combo.tier;
    this.lastMult = combo.mult;
    writeHidden(this.element, isTakeoverActive || (!paint.visible && !this.isBroken));
    writeAttr(this.host.dock, "data-combo", paint.visible ? paint.tier : null);
    writeAttr(this.element, "data-tier", paint.tier);
    writeAttr(this.element, "data-hot", paint.isHot ? "true" : null);
    writeAttr(this.host.chip, "data-tier", paint.visible ? paint.tier : null);
    if (!this.isBroken) writeStyle(this.element, "--combo-fill", paint.fill);
  }

  destroy(): void {
    clearTimeout(this.breakTimer);
    clearTimeout(this.bumpTimer);
    this.element.remove();
  }

  private tierUp(tier: ComboTier, mult: number): void {
    writeAttr(this.host.chip, "data-bump", "true");
    clearTimeout(this.bumpTimer);
    this.bumpTimer = setTimeout(() => {
      writeAttr(this.host.chip, "data-bump", null);
    }, BUMP_MS);
    this.host.pop(comboTierUpText(tier, mult), "combo");
  }

  private startBreak(previousMult: number): void {
    this.isBroken = true;
    writeAttr(this.host.dock, "data-broken", "true");
    writeText(this.lost, comboLostText(previousMult, this.host.reducedMotion()));
    writeHidden(this.lost, false);
    writeStyle(this.element, "--combo-fill", "0");
    this.host.pop("COMBO LOST", "break");
    clearTimeout(this.breakTimer);
    this.breakTimer = setTimeout(() => {
      this.isBroken = false;
      writeAttr(this.host.dock, "data-broken", null);
      writeHidden(this.lost, true);
      writeHidden(this.element, this.host.dock.dataset["combo"] === undefined);
    }, BREAK_MS);
  }
}
