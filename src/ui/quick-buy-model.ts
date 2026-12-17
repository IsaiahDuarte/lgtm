/**
 * Pure model of the phone's Next Upgrade quick-buy (Rico's Haul's one-screen upgrade button): the
 * single best next upgrade across revealed categories, its level tag, price, a saving-up fill and
 * the cue on the right (`Buy`, or a bare ETA). DOM-free so it runs in Vitest (node).
 */
import type { UpgradeCategory } from "../core/domain-types";
import type { GameState } from "../core/state";
import { revealedCategories } from "./disclosure";
import { nextBuy } from "./upgrade-model";
import { formatEtaShort, formatPrice, nextBuyLabel, nextLevelTag } from "./upgrades-format";

/** Everything the quick-buy button renders. */
export interface QuickBuyModel {
  /** Upgrade a tap buys (only when `affordable`); null when nothing is left to buy. */
  readonly target: { readonly category: UpgradeCategory; readonly upgradeId: string } | null;
  readonly name: string;
  readonly level: string;
  readonly price: string;
  /**
   * Right-hand cue: `Buy` when affordable, else the bare ETA (`0:34`), else empty (hidden: the fill
   * and price already show saving progress, so the name never truncates on a 360px phone).
   */
  readonly cue: string;
  readonly affordable: boolean;
  /** 0..1 saved fraction (1 when affordable) for the fill behind the button. */
  readonly progress: number;
  readonly ariaLabel: string;
}

const ALL_BOUGHT: QuickBuyModel = {
  target: null,
  name: "All upgrades bought",
  level: "",
  price: "",
  cue: "",
  affordable: false,
  progress: 1,
  ariaLabel: "All upgrades bought. New ones unlock as you progress.",
};

/** Next Upgrade quick-buy for the current state. */
export function buildQuickBuy(state: GameState): QuickBuyModel {
  const row = nextBuy(state, revealedCategories(state));
  if (!row) return ALL_BOUGHT;
  return {
    target: { category: row.def.category, upgradeId: row.def.id },
    name: row.name,
    level: nextLevelTag(row),
    price: formatPrice(row.cost, row.def.currency),
    cue: row.affordable ? "Buy" : formatEtaShort(row.etaSec),
    affordable: row.affordable,
    progress: row.progress,
    ariaLabel: nextBuyLabel(row),
  };
}
