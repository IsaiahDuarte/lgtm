/**
 * Act 2+ Agent Stance & Risky Modes controls at the top of the Tools tab:
 *  - Unified Agent Stance segmented control (`Standard | Careful | Ultra | YOLO`), driving both
 *    prompt generation (Act 2+) and Swarm auto-review policy (Act 3+).
 *  - Risky mode switches (`YOLO Mode`, `Friday Deploys`), each shown only once unlocked.
 * Act 1 and early Act 2 show nothing new. Reuses `role="switch"` and `role="radiogroup"` (≥44px).
 */
import { getUpgradeCopy } from "../core/content/catalog";
import { PROMPT_STANCES, getPromptStanceDef } from "../core/content/v6/prompt-stances";
import type { ToggleFeatureKey } from "../core/domain-types";
import type { GameState, PromptStance } from "../core/state";
import { selectStanceView } from "../core/selectors/v6-selectors";
import { button, el, writeAttr, writeHidden, writeText } from "./dom";
import { buildSwitch } from "./settings-controls";
import type { Dispatch } from "./view";

/** Toggle key → the Tools upgrade that unlocks it. */
export const RISK_UNLOCKS: Readonly<Record<ToggleFeatureKey, string>> = {
  yoloMode: "yolo_mode_unlock",
  fridayDeploys: "friday_deploys_unlock",
};

const STANCE_BUTTON_LABELS: Readonly<Record<PromptStance, string>> = {
  standard: "Standard",
  careful: "Careful",
  ultra: "Ultra",
  yolo: "YOLO",
};

const SWARM_HINTS: Readonly<Record<PromptStance, string>> = {
  standard: "50% Swarm review",
  careful: "100% Swarm review",
  ultra: "50% Swarm review",
  yolo: "Skip Swarm review",
};

/** True once the unlock upgrade for `feature` is owned. */
export function riskUnlocked(state: GameState, feature: ToggleFeatureKey): boolean {
  return (state.upgrades.tools[RISK_UNLOCKS[feature]] ?? 0) > 0;
}

/** Human-readable effect summary for the active unified Agent Stance. */
export function stanceEffectText(stance: PromptStance, isAct3: boolean): string {
  const def = getPromptStanceDef(stance);
  const base = stance === "standard" ? "Balanced · 1× tokens" : `${def.effect} · ${def.costText}`;
  return isAct3 ? `${base} · ${SWARM_HINTS[stance]}` : base;
}

export interface RiskTogglesView {
  readonly element: HTMLDivElement;
  update(state: GameState, visible: boolean): void;
}

interface StanceRadio {
  readonly stance: PromptStance;
  readonly btn: HTMLButtonElement;
}

interface StanceRow {
  readonly row: HTMLDivElement;
  readonly hint: HTMLSpanElement;
  readonly radios: readonly StanceRadio[];
}

function buildStanceRow(dispatch: Dispatch): StanceRow {
  const row = el("div", "risk-stance");
  const head = el("div", "risk-stance-head");
  const label = el("span", "risk-stance-lbl", "Agent Stance");
  const hint = el("span", "risk-stance-hint");
  head.append(label, hint);
  const group = el("div", "risk-stance-group");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", "Agent Stance");
  const radios = PROMPT_STANCES.map((def) => {
    const btn = button("tactile-btn tactile-sm risk-stance-btn");
    btn.setAttribute("role", "radio");
    btn.dataset["stance"] = def.stance;
    btn.textContent = STANCE_BUTTON_LABELS[def.stance];
    btn.addEventListener("click", () => {
      dispatch({ type: "SetPromptStance", stance: def.stance });
    });
    group.append(btn);
    return { stance: def.stance, btn };
  });
  row.append(head, group);
  return { row, hint, radios };
}

function updateStanceRow(stanceRow: StanceRow, state: GameState): boolean {
  const view = selectStanceView(state);
  writeHidden(stanceRow.row, !view.unlocked);
  if (!view.unlocked) return false;
  const active = view.current;
  writeText(stanceRow.hint, stanceEffectText(active, state.clock.act >= 3));
  for (const { stance, btn } of stanceRow.radios) {
    const checked = stance === active;
    writeAttr(btn, "aria-checked", checked ? "true" : "false");
    writeAttr(btn, "tabindex", checked ? "0" : "-1");
  }
  return true;
}

/** Creates the unified Agent Stance + Risky Modes section at the top of Tools. */
export function createRiskToggles(dispatch: Dispatch): RiskTogglesView {
  const element = el("div", "risk");
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", "Agent stance and risky modes");
  const stanceRow = buildStanceRow(dispatch);
  element.append(stanceRow.row);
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
      let any = updateStanceRow(stanceRow, state);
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
