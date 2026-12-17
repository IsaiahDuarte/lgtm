/**
 * The phone's Next Upgrade quick-buy (`button.quick-buy`) in the bottom bar: name, level tag and
 * price over a saving-up fill; lights up with a `Buy` cue when affordable. Tap buys right from the
 * Code screen, hold keeps buying (Rico's Haul `quickbuy.js`). Guarded writes only.
 */
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { bindHoldToRepeat } from "./hold-repeat";
import type { QuickBuyModel } from "./quick-buy-model";
import { buildQuickBuy } from "./quick-buy-model";
import type { Dispatch, UiView } from "./view";

interface QuickBuyNodes {
  readonly root: HTMLButtonElement;
  readonly name: HTMLSpanElement;
  readonly level: HTMLSpanElement;
  readonly price: HTMLSpanElement;
  readonly cue: HTMLSpanElement;
}

function buildNodes(): QuickBuyNodes {
  const root = button("quick-buy");
  const fill = el("span", "qb-fill");
  fill.setAttribute("aria-hidden", "true");
  const glyph = el("span", "qb-glyph");
  glyph.setAttribute("aria-hidden", "true");
  glyph.append(icon("up"));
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
  return { root, name, level, price, cue };
}

function render(nodes: QuickBuyNodes, model: QuickBuyModel): void {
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
