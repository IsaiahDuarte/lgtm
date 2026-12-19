/**
 * Act 2+ Agent Stance & Risky Modes controls at the top of the Tools tab:
 *  - Latching 4-key Agent Stance radio bank (`Standard | Careful | Ultra | YOLO`) with compare-
 *    before-tap sub-lines, fixed 2-line Gain/Cost readout, WAI-ARIA arrow navigation, and desktop
 *    hover/focus preview.
 *  - Separated `Risky modes` switches (`Auto-LGTM`, `Friday Deploys`), shown only once unlocked.
 */
import { getUpgradeCopy } from "../core/content/catalog";
import { PROMPT_STANCES } from "../core/content/v6/prompt-stances";
import type { ToggleFeatureKey } from "../core/domain-types";
import { selectStanceView } from "../core/selectors/v6-selectors";
import type { GameState, PromptStance } from "../core/state";
import { button, el, writeAttr, writeHidden, writeText } from "./dom";
import { buildSwitch } from "./settings-controls";
import { stanceReadout } from "./stance-readout";
import { nextTabIndex } from "./tablist";
import { createSeatsRow } from "./v9-seats-row";
import type { Dispatch } from "./view";

export { stanceReadout } from "./stance-readout";

/** Toggle key → the Tools upgrade that unlocks it. */
export const RISK_UNLOCKS: Readonly<Record<ToggleFeatureKey, string>> = {
  yoloMode: "yolo_mode_unlock",
  fridayDeploys: "friday_deploys_unlock",
};

const STANCE_LABELS: Readonly<Record<PromptStance, string>> = {
  standard: "Standard",
  careful: "Careful",
  ultra: "Ultra",
  yolo: "YOLO",
};

const READOUT_ID = "risk-stance-readout";
const LABEL_ID = "risk-stance-lbl";

/** True once the unlock upgrade for `feature` is owned. */
export function riskUnlocked(state: GameState, feature: ToggleFeatureKey): boolean {
  return (state.upgrades.tools[RISK_UNLOCKS[feature]] ?? 0) > 0;
}

export interface RiskTogglesView {
  readonly element: HTMLDivElement;
  update(state: GameState, visible: boolean): void;
}

interface StanceRadio {
  readonly stance: PromptStance;
  readonly btn: HTMLButtonElement;
}

interface ReadoutNodes {
  readonly list: HTMLDListElement;
  readonly gain: HTMLElement;
  readonly cost: HTMLElement;
}

interface StanceBank {
  readonly row: HTMLDivElement;
  readonly radios: readonly StanceRadio[];
  readonly readout: ReadoutNodes;
  sync(state: GameState): boolean;
}

function canHover(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(hover: hover)").matches;
}

function buildReadout(): ReadoutNodes {
  const list = el("dl", "stance-readout");
  list.id = READOUT_ID;
  const gainDt = el("dt", "", "Gain");
  gainDt.dataset["slot"] = "gain";
  const gain = el("dd");
  gain.dataset["slot"] = "gain";
  const costDt = el("dt", "", "Cost");
  costDt.dataset["slot"] = "cost";
  const cost = el("dd");
  cost.dataset["slot"] = "cost";
  list.append(gainDt, gain, costDt, cost);
  return { list, gain, cost };
}

function writeReadout(
  nodes: ReadoutNodes,
  stance: PromptStance,
  isAct3: boolean,
  preview: boolean,
): void {
  const r = stanceReadout(stance, isAct3);
  writeAttr(nodes.list, "data-stance", stance);
  writeAttr(nodes.list, "data-preview", preview ? "true" : null);
  writeText(nodes.gain, r.gain);
  writeText(nodes.cost, r.cost);
}

function buildRadioButton(stance: PromptStance, onPick: () => void): HTMLButtonElement {
  const btn = button("tactile-btn risk-stance-btn");
  btn.setAttribute("role", "radio");
  btn.dataset["stance"] = stance;
  const name = el("span", "risk-stance-name", STANCE_LABELS[stance]);
  const sub = el("span", "risk-stance-sub", stanceReadout(stance, false).sub);
  btn.append(name, sub);
  btn.addEventListener("click", onPick);
  return btn;
}

function bindPreviewAndKeys(
  group: HTMLDivElement,
  radios: readonly StanceRadio[],
  getActive: () => PromptStance,
  onSelect: (stance: PromptStance) => void,
  onPreview: (stance: PromptStance | null) => void,
): void {
  group.addEventListener("keydown", (event) => {
    const idx = radios.findIndex((r) => r.stance === getActive());
    const next = nextTabIndex(idx, radios.length, event.key, "horizontal");
    const target = next === null ? undefined : radios[next];
    if (!target) return;
    event.preventDefault();
    onPreview(null);
    onSelect(target.stance);
    target.btn.focus();
  });
  for (const { stance, btn } of radios) {
    const enter = (event: PointerEvent | FocusEvent): void => {
      const isMouse = event instanceof PointerEvent ? event.pointerType === "mouse" : canHover();
      if (isMouse && stance !== getActive()) onPreview(stance);
    };
    const leave = (): void => {
      onPreview(null);
    };
    btn.addEventListener("pointerenter", enter);
    btn.addEventListener("focus", enter);
    btn.addEventListener("pointerleave", leave);
    btn.addEventListener("blur", leave);
  }
}

function syncRadioStates(radios: readonly StanceRadio[], active: PromptStance): void {
  for (const { stance, btn } of radios) {
    const checked = stance === active;
    writeAttr(btn, "aria-checked", checked ? "true" : "false");
    writeAttr(btn, "tabindex", checked ? "0" : "-1");
    writeAttr(btn, "aria-describedby", checked ? READOUT_ID : null);
  }
}

function buildStanceGroup(onPick: (stance: PromptStance) => void): {
  readonly group: HTMLDivElement;
  readonly radios: readonly StanceRadio[];
} {
  const group = el("div", "risk-stance-group");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-labelledby", LABEL_ID);
  const radios = PROMPT_STANCES.map(({ stance }) => ({
    stance,
    btn: buildRadioButton(stance, () => {
      onPick(stance);
    }),
  }));
  for (const { btn } of radios) group.append(btn);
  return { group, radios };
}

interface BankState {
  active: PromptStance;
  isAct3: boolean;
  preview: PromptStance | null;
}

function paintBankReadout(readout: ReadoutNodes, st: BankState): void {
  const shown = st.preview !== null && st.preview !== st.active ? st.preview : st.active;
  writeReadout(readout, shown, st.isAct3, shown !== st.active);
}

function buildStanceBank(dispatch: Dispatch): StanceBank {
  const row = el("div", "risk-stance");
  const label = el("span", "risk-stance-lbl", "Agent Stance");
  label.id = LABEL_ID;
  const readout = buildReadout();
  const st: BankState = { active: "standard", isAct3: false, preview: null };
  const select = (stance: PromptStance): void => {
    st.preview = null;
    dispatch({ type: "SetPromptStance", stance });
  };
  const { group, radios } = buildStanceGroup(select);
  bindPreviewAndKeys(
    group,
    radios,
    () => st.active,
    select,
    (next) => {
      st.preview = next;
      paintBankReadout(readout, st);
    },
  );
  row.append(label, group, readout.list);
  return {
    row,
    radios,
    readout,
    sync(state) {
      const view = selectStanceView(state);
      writeHidden(row, !view.unlocked);
      if (!view.unlocked) return false;
      st.active = view.current;
      st.isAct3 = state.clock.act >= 3;
      if (st.preview === st.active) st.preview = null;
      paintBankReadout(readout, st);
      syncRadioStates(radios, st.active);
      return true;
    },
  };
}

/** Creates the unified Seats + Agent Stance radio bank + Risky Modes section at the top of Tools. */
export function createRiskToggles(dispatch: Dispatch): RiskTogglesView {
  const element = el("div", "risk");
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", "Agent seats, stance, and risky modes");
  const seats = createSeatsRow();
  const bank = buildStanceBank(dispatch);
  const modesLabel = el("span", "risk-modes-lbl", "Risky modes");
  modesLabel.hidden = true;
  element.append(seats.element, bank.row, modesLabel);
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
      const hasSeats = seats.sync(state);
      const hasStance = bank.sync(state);
      let hasSwitch = false;
      for (const { feature, control } of switches) {
        const unlocked = riskUnlocked(state, feature);
        hasSwitch ||= unlocked;
        writeHidden(control.row, !unlocked);
        control.setChecked(state.upgrades.toggles[feature]);
      }
      writeHidden(modesLabel, !hasSwitch);
      writeHidden(element, !visible || (!hasSeats && !hasStance && !hasSwitch));
    },
  };
}
