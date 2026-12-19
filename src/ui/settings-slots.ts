/**
 * Save Slot cards for Settings › Saves: 3 `.slot-card` entries with active highlight, neutral
 * tactile Load/Start key, quiet Export/Import/Reset buttons, and two-tap inline Reset confirmation
 * ("Tap again to erase", text-only `--danger` warning, auto-disarms after 4s or on blur).
 */
import { button, el, writeAttr, writeDisabled, writeHidden, writeText } from "./dom";

/** Zero-based save slot index (3 slots from day one, engineering.md §7). */
export type SaveSlotIndex = 0 | 1 | 2;

export interface SaveSlotSummary {
  readonly slot: SaveSlotIndex;
  readonly isActive: boolean;
  readonly isEmpty: boolean;
  readonly summary: string;
  readonly savedAtLabel: string;
}

export interface SaveSlotCallbacks {
  readonly onSelectSlot: (slot: SaveSlotIndex) => void;
  readonly onResetSlot: (slot: SaveSlotIndex) => void;
  readonly onExportSlot: (slot: SaveSlotIndex) => void;
  readonly onImportSlot: (slot: SaveSlotIndex, rawJson: string) => boolean | string;
}

export interface SaveSlotsView {
  readonly element: HTMLDivElement;
  update(slots: readonly SaveSlotSummary[]): void;
  resetConfirmState(): void;
  destroy(): void;
}

const SLOT_INDICES: readonly SaveSlotIndex[] = [0, 1, 2];
const ARM_TIMEOUT_MS = 4000;

interface SlotCardNodes {
  readonly slot: SaveSlotIndex;
  readonly item: HTMLLIElement;
  readonly title: HTMLSpanElement;
  readonly headActions: HTMLDivElement;
  readonly playing: HTMLSpanElement;
  readonly loadBtn: HTMLButtonElement;
  readonly summary: HTMLParagraphElement;
  readonly savedAt: HTMLParagraphElement;
  readonly actRow: HTMLDivElement;
  readonly exportBtn: HTMLButtonElement;
  readonly importBtn: HTMLButtonElement;
  readonly resetBtn: HTMLButtonElement;
}

interface SlotRowActions {
  readonly onSelect: (slot: SaveSlotIndex) => void;
  readonly onExport: (slot: SaveSlotIndex) => void;
  readonly onImport: (slot: SaveSlotIndex) => void;
  readonly onReset: (slot: SaveSlotIndex) => void;
  readonly onBlurReset: (slot: SaveSlotIndex) => void;
}

function buildSlotButtons(slot: SaveSlotIndex, actions: SlotRowActions) {
  const num = String(slot + 1);
  const loadBtn = button("tactile-btn slot-load", "Load");
  const exportBtn = button("btn btn-sm", "Export");
  const importBtn = button("btn btn-sm", "Import");
  const resetBtn = button("btn btn-sm slot-reset", "Reset");
  loadBtn.setAttribute("aria-label", `Switch to save slot ${num}`);
  exportBtn.setAttribute("aria-label", `Export save slot ${num}`);
  importBtn.setAttribute("aria-label", `Import save into slot ${num}`);
  resetBtn.setAttribute("aria-label", `Reset save slot ${num}`);
  loadBtn.addEventListener("click", () => {
    actions.onSelect(slot);
  });
  exportBtn.addEventListener("click", () => {
    actions.onExport(slot);
  });
  importBtn.addEventListener("click", () => {
    actions.onImport(slot);
  });
  resetBtn.addEventListener("click", () => {
    actions.onReset(slot);
  });
  resetBtn.addEventListener("blur", () => {
    actions.onBlurReset(slot);
  });
  return { loadBtn, exportBtn, importBtn, resetBtn };
}

function buildSlotCard(slot: SaveSlotIndex, actions: SlotRowActions): SlotCardNodes {
  const num = String(slot + 1);
  const item = el("li", "slot-card");
  const head = el("div", "slot-head");
  const title = el("span", "slot-title", `Slot ${num}`);
  const playing = el("span", "slot-playing");
  const dot = el("span", "badge badge-accent badge-dot");
  dot.setAttribute("aria-hidden", "true");
  playing.append(dot, el("span", "", "Playing"));
  const btns = buildSlotButtons(slot, actions);
  const headActions = el("div", "slot-head-actions");
  headActions.append(playing, btns.loadBtn);
  head.append(title, headActions);
  const summary = el("p", "slot-summary", "Empty slot");
  const savedAt = el("p", "slot-time");
  const actRow = el("div", "slot-actions");
  actRow.append(btns.exportBtn, btns.importBtn, btns.resetBtn);
  item.append(head, summary, savedAt, actRow);
  return { slot, item, title, headActions, playing, summary, savedAt, actRow, ...btns };
}

function syncImportPlacement(card: SlotCardNodes, compactEmpty: boolean): void {
  if (compactEmpty) {
    if (card.importBtn.parentElement !== card.headActions) {
      card.headActions.insertBefore(card.importBtn, card.loadBtn);
    }
  } else if (card.importBtn.parentElement !== card.actRow) {
    card.actRow.insertBefore(card.importBtn, card.resetBtn);
  }
  writeHidden(card.actRow, compactEmpty);
}

function renderSlotCard(card: SlotCardNodes, data: SaveSlotSummary, armed: boolean): void {
  const num = String(card.slot + 1);
  const compactEmpty = data.isEmpty && !data.isActive;
  writeAttr(card.item, "data-active", data.isActive ? "true" : null);
  writeAttr(card.item, "data-empty", data.isEmpty ? "true" : null);
  writeText(card.title, data.isEmpty ? `Slot ${num} · Empty` : `Slot ${num}`);
  writeHidden(card.playing, !data.isActive);
  writeHidden(card.loadBtn, data.isActive);
  writeText(card.loadBtn, data.isEmpty ? "Start" : "Load");
  writeHidden(card.summary, data.isEmpty);
  writeText(card.summary, data.summary);
  writeHidden(card.savedAt, data.isEmpty || data.savedAtLabel === "");
  writeText(card.savedAt, data.savedAtLabel);
  writeDisabled(card.exportBtn, data.isEmpty);
  writeHidden(card.exportBtn, data.isEmpty);
  writeDisabled(card.resetBtn, compactEmpty);
  writeHidden(card.resetBtn, compactEmpty);
  syncImportPlacement(card, compactEmpty);
  writeText(card.resetBtn, armed ? "Tap again to erase" : "Reset");
  writeAttr(card.resetBtn, "data-armed", armed ? "true" : null);
  writeAttr(
    card.resetBtn,
    "aria-label",
    armed ? `Tap again to erase save slot ${num}` : `Reset save slot ${num}`,
  );
}

function createImportInput(
  onFileText: (text: string) => void,
  onReadError: () => void,
): HTMLInputElement {
  const input = el("input", "sr-only");
  input.type = "file";
  input.accept = ".json,application/json";
  input.setAttribute("aria-hidden", "true");
  input.tabIndex = -1;
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    void file.text().then(onFileText, onReadError);
  });
  return input;
}

interface SlotsControllerState {
  confirmingSlot: SaveSlotIndex | null;
  armTimer: number | undefined;
  importTarget: SaveSlotIndex;
  lastSlots: readonly SaveSlotSummary[];
  readonly fileInput: HTMLInputElement;
  readonly rerender: () => void;
  readonly clearArm: () => void;
}

function armReset(
  target: SaveSlotIndex,
  state: SlotsControllerState,
  onStatus: (message: string) => void,
): void {
  state.clearArm();
  state.confirmingSlot = target;
  state.armTimer = window.setTimeout(() => {
    state.clearArm();
    state.rerender();
  }, ARM_TIMEOUT_MS);
  state.rerender();
  onStatus(`Tap again to erase Slot ${String(target + 1)}.`);
}

function buildSlotActions(
  callbacks: SaveSlotCallbacks,
  onStatus: (message: string) => void,
  onLoaded: (slot: SaveSlotIndex) => void,
  state: SlotsControllerState,
): SlotRowActions {
  return {
    onSelect(target) {
      state.clearArm();
      callbacks.onSelectSlot(target);
      onLoaded(target);
    },
    onExport(target) {
      state.clearArm();
      callbacks.onExportSlot(target);
      onStatus(`Exported Slot ${String(target + 1)}.`);
    },
    onImport(target) {
      state.clearArm();
      state.importTarget = target;
      state.fileInput.click();
    },
    onReset(target) {
      if (state.confirmingSlot !== target) {
        armReset(target, state, onStatus);
        return;
      }
      state.clearArm();
      callbacks.onResetSlot(target);
      onStatus(`Reset Slot ${String(target + 1)}.`);
    },
    onBlurReset(target) {
      if (state.confirmingSlot !== target) return;
      state.clearArm();
      state.rerender();
    },
  };
}

function importOutcomeMessage(slot: SaveSlotIndex, outcome: boolean | string): string {
  if (outcome === true) return `Imported save into Slot ${String(slot + 1)}.`;
  return typeof outcome === "string" ? outcome : "Could not import save file.";
}

function renderAllCards(rows: readonly SlotCardNodes[], state: SlotsControllerState): void {
  for (const row of rows) {
    const data = state.lastSlots.find((s) => s.slot === row.slot);
    if (data) renderSlotCard(row, data, state.confirmingSlot === row.slot);
  }
}

function createSlotsState(
  callbacks: SaveSlotCallbacks,
  onStatus: (message: string) => void,
  getRows: () => readonly SlotCardNodes[],
): SlotsControllerState {
  const state: SlotsControllerState = {
    confirmingSlot: null,
    armTimer: undefined,
    importTarget: 0,
    lastSlots: [],
    fileInput: createImportInput(
      (rawJson) => {
        const outcome = callbacks.onImportSlot(state.importTarget, rawJson);
        onStatus(importOutcomeMessage(state.importTarget, outcome));
      },
      () => {
        onStatus("Could not read save file.");
      },
    ),
    rerender: () => {
      renderAllCards(getRows(), state);
    },
    clearArm: () => {
      if (state.armTimer !== undefined) window.clearTimeout(state.armTimer);
      state.armTimer = undefined;
      state.confirmingSlot = null;
    },
  };
  return state;
}

/** Creates the 3-slot save card list for Settings › Saves. */
export function createSaveSlotsView(
  callbacks: SaveSlotCallbacks,
  onStatus: (message: string) => void,
  onLoaded: (slot: SaveSlotIndex) => void = () => undefined,
): SaveSlotsView {
  const element = el("div", "slot-wrap");
  const list = el("ul", "slot-list");
  let rows: readonly SlotCardNodes[] = [];
  const state = createSlotsState(callbacks, onStatus, () => rows);
  const actions = buildSlotActions(callbacks, onStatus, onLoaded, state);
  rows = SLOT_INDICES.map((slot) => buildSlotCard(slot, actions));
  list.append(...rows.map((r) => r.item));
  element.append(list, state.fileInput);
  return {
    element,
    update(slots) {
      state.lastSlots = slots;
      state.rerender();
    },
    resetConfirmState() {
      state.clearArm();
      state.rerender();
    },
    destroy() {
      state.clearArm();
      element.remove();
    },
  };
}
