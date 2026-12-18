/**
 * DOM for the token fuel gauge inside the Prompt button: one ◆ pip per token (small tanks) or an
 * inline bar (large tanks), plus `◆ 8/10`. Pips fill with a short animated refill; reduced motion
 * just snaps. Guarded writes only.
 */
import { el, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import type { DockFuel } from "./dock-fuel";

/** Fuel gauge handle. */
export interface FuelGaugeView {
  readonly element: HTMLSpanElement;
  update(fuel: DockFuel | null): void;
}

/** Creates the gauge (hidden until the dock focus carries fuel). */
export function createFuelGauge(): FuelGaugeView {
  const element = el("span", "dock-fuel");
  element.setAttribute("aria-hidden", "true");
  element.hidden = true;
  const pips = el("span", "fuel-pips");
  const bar = el("span", "fuel-bar");
  const text = el("span", "fuel-txt num");
  element.append(pips, bar, text);
  let pipCount = -1;
  let lastTokens = -1;
  return {
    element,
    update(fuel) {
      writeHidden(element, fuel === null);
      if (fuel === null) return;
      writeText(text, fuel.text);
      writeAttr(element, "data-low", fuel.tokens < fuel.cost ? "true" : null);
      const usePips = fuel.pips !== null;
      writeHidden(pips, !usePips);
      writeHidden(bar, usePips);
      writeStyle(bar, "--p", fuel.ratio.toFixed(3));
      if (!usePips) return;
      const pipsRebuilt = fuel.pips !== pipCount;
      if (pipsRebuilt) {
        pipCount = fuel.pips;
        pips.replaceChildren(...Array.from({ length: pipCount }, () => el("i")));
      }
      if (!pipsRebuilt && fuel.tokens === lastTokens) return;
      const refilled = !pipsRebuilt && lastTokens >= 0 && fuel.tokens > lastTokens;
      lastTokens = fuel.tokens;
      let index = 0;
      for (const pip of Array.from(pips.children)) {
        const on = index < fuel.tokens;
        writeAttr(pip, "data-on", on ? "true" : null);
        writeAttr(pip, "data-new", refilled && index === fuel.tokens - 1 ? "true" : null);
        index += 1;
      }
    },
  };
}
