/**
 * Act 2 risk switches (YOLO Mode, Friday Deploys) at the top of the Tools tab. Each row appears only
 * once its unlock upgrade is owned, so Act 1 and early Act 2 show nothing new. Reuses the Settings
 * switch row (role="switch", ≥44px target) and dispatches `ToggleFeature`.
 */
import { getUpgradeCopy } from "../core/content/catalog";
import type { ToggleFeatureKey } from "../core/domain-types";
import type { GameState } from "../core/state";
import { el, writeHidden } from "./dom";
import { buildSwitch } from "./settings-controls";
import type { Dispatch } from "./view";

/** Toggle key → the Tools upgrade that unlocks it. */
export const RISK_UNLOCKS: Readonly<Record<ToggleFeatureKey, string>> = {
  yoloMode: "yolo_mode_unlock",
  fridayDeploys: "friday_deploys_unlock",
};

/** True once the unlock upgrade for `feature` is owned. */
export function riskUnlocked(state: GameState, feature: ToggleFeatureKey): boolean {
  return (state.upgrades.tools[RISK_UNLOCKS[feature]] ?? 0) > 0;
}

export interface RiskTogglesView {
  readonly element: HTMLDivElement;
  update(state: GameState, visible: boolean): void;
}

/** Creates the risk switch group (hidden until at least one switch is unlocked). */
export function createRiskToggles(dispatch: Dispatch): RiskTogglesView {
  const element = el("div", "risk");
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", "Risky modes");
  const features: readonly ToggleFeatureKey[] = ["yoloMode", "fridayDeploys"];
  const switches = features.map((feature) => {
    const copy = getUpgradeCopy(RISK_UNLOCKS[feature]);
    const control = buildSwitch(copy?.name ?? feature, copy?.effectText ?? "", (enabled) => {
      dispatch({ type: "ToggleFeature", feature, enabled });
    });
    element.append(control.row);
    return { feature, control };
  });
  return {
    element,
    update(state, visible) {
      let any = false;
      for (const { feature, control } of switches) {
        const unlocked = riskUnlocked(state, feature);
        any ||= unlocked;
        writeHidden(control.row, !unlocked);
        control.setChecked(state.upgrades.toggles[feature]);
      }
      writeHidden(element, !visible || !any);
    },
  };
}
