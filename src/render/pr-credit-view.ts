/**
 * The PR card's `.pr-credit` chip (spec §1.4): `layers` icon + `3× big` (phone) / `196 → 62 big
 * hunks` (a wide card, CSS container swap) + an optional `tok/s` badge. When the credit target drops
 * on the same ticket (an upgrade landed) the chip and the count get `data-bumped` for 900 ms.
 */
import type { ActivePrStageSnapshot } from "../core/selectors/stage-selectors";
import { el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { buildPrCredit } from "./pr-credit-model";

const BUMP_MS = 900;

export interface PrCreditChip {
  readonly element: HTMLSpanElement;
  /** Updates the chip; returns the spoken suffix for the card's aria-label ("" when hidden). */
  update(snapshot: ActivePrStageSnapshot, count: HTMLElement): string;
  destroy(): void;
}

/** Creates the chip (mount right after `.pr-card-count`). */
export function createPrCreditChip(): PrCreditChip {
  const element = el("span", "pr-credit num");
  element.setAttribute("aria-hidden", "true");
  element.hidden = true;
  const short = el("span", "pr-credit-short");
  const long = el("span", "pr-credit-long");
  const rate = el("span", "pr-credit-rate");
  element.append(icon("layers", "icon-xs"), short, long, rate);
  let lastTicket: number | null = null;
  let lastTarget = 0;
  let bumpTimer: ReturnType<typeof setTimeout> | undefined;
  const bump = (count: HTMLElement): void => {
    writeAttr(element, "data-bumped", "true");
    writeAttr(count, "data-bumped", "true");
    clearTimeout(bumpTimer);
    bumpTimer = setTimeout(() => {
      writeAttr(element, "data-bumped", null);
      writeAttr(count, "data-bumped", null);
    }, BUMP_MS);
  };
  return {
    element,
    update(snapshot, count) {
      const model = buildPrCredit(snapshot);
      const isSameTicket = snapshot.ticketNumber === lastTicket;
      if (isSameTicket && snapshot.hunksTarget < lastTarget) bump(count);
      lastTicket = snapshot.ticketNumber;
      lastTarget = snapshot.hunksTarget;
      writeHidden(element, model === null);
      writeText(short, model?.short ?? "");
      writeText(long, model?.long ?? "");
      writeHidden(rate, model?.rate == null);
      writeText(rate, model?.rate ?? "");
      return model === null ? "" : ` ${model.spoken}.`;
    },
    destroy() {
      clearTimeout(bumpTimer);
    },
  };
}
