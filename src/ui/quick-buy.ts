/**
 * The phone's Next Upgrade Quick-Buy (`button.quick-buy`) in the bottom bar: a currency glyph, the
 * upgrade name, level tag and price over a saving-up fill. A filled `.tactile-gold` key when
 * affordable (tap buys, hold keeps buying); a quiet disabled key while saving up. CSS hides it while
 * the phone Upgrades sheet is open, where the Next Buy card is the one CTA. Guarded writes only.
 */
import type { GameState } from "../core/state";
import { button, el, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import { bindHoldToRepeat } from "./hold-repeat";
import type { QuickBuyModel } from "./quick-buy-model";
import { buildQuickBuy } from "./quick-buy-model";
import type { Dispatch, UiView } from "./view";

interface QuickBuyNodes {
  readonly root: HTMLButtonElement;
  readonly glyph: HTMLSpanElement;
  readonly name: HTMLSpanElement;
  readonly level: HTMLSpanElement;
  readonly price: HTMLSpanElement;
  readonly cue: HTMLSpanElement;
}

function buildNodes(): QuickBuyNodes {
  const root = button("quick-buy tactile-btn");
  const fill = el("span", "qb-fill");
  fill.setAttribute("aria-hidden", "true");
  const glyph = el("span", "qb-glyph num");
  glyph.setAttribute("aria-hidden", "true");
  const name = el("span", "qb-name");
  const level = el("span", "qb-lvl");
  const price = el("span", "qb-price num");
  const meta = el("span", "qb-meta");
  meta.append(level, price);
  const text = el("span", "qb-text");
  text.append(name, meta);
  const cue = el("span", "qb-cue");
  cue.setAttribute("aria-hidden", "true");
  root.append(fill, glyph, text, cue);
  return { root, glyph, name, level, price, cue };
}

function render(nodes: QuickBuyNodes, model: QuickBuyModel): void {
  writeText(nodes.glyph, model.glyph);
  writeHidden(nodes.glyph, model.glyph === "");
  writeText(nodes.name, model.name);
  writeText(nodes.level, model.level);
  writeHidden(nodes.level, model.level === "");
  writeText(nodes.price, model.price);
  writeHidden(nodes.price, model.price === "");
  writeText(nodes.cue, model.cue);
  writeHidden(nodes.cue, model.cue === "");
  writeAttr(nodes.root, "aria-label", model.ariaLabel);
  writeAttr(nodes.root, "aria-disabled", model.affordable ? null : "true");
  writeAttr(nodes.root, "data-afford", model.affordable ? "true" : null);
  writeAttr(nodes.root, "data-empty", model.target === null ? "true" : null);
  writeClass(nodes.root, "tactile-gold", model.affordable);
  writeStyle(nodes.root, "--p", model.progress.toFixed(3));
}

/** Creates the quick-buy; the app nav mounts `element` first in the phone bottom bar. */
export function createQuickBuy(dispatch: Dispatch): UiView {
  const nodes = buildNodes();
  let model: QuickBuyModel | null = null;
  const buy = (): boolean => {
    const target = model?.target;
    if (!model?.affordable || !target) return false;
    // The shell re-renders synchronously, so `model` is the post-purchase one on the next step.
    dispatch({ type: "BuyUpgrade", category: target.category, upgradeId: target.upgradeId });
    return true;
  };
  const unbind = bindHoldToRepeat(nodes.root, () => buy);
  return {
    element: nodes.root,
    update(state: GameState) {
      model = buildQuickBuy(state);
      render(nodes, model);
    },
    destroy() {
      unbind();
      nodes.root.remove();
    },
  };
}
