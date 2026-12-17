/**
 * Save Slots section for the Settings modal: 3 slots with Load/Active, Export, Import (file picker)
 * and a two-tap inline Reset confirmation (no window.confirm). Guarded DOM writes only.
 */
import { button, el, writeAttr, writeDisabled, writeHidden, writeText } from "./dom";

/** Zero-based save slot index (3 slots from day one, engineering.md §7). */
export type SaveSlotIndex = 0 | 1 | 2;

/** Presentation snapshot for a single save slot. */
export interface SaveSlotSummary {
  readonly slot: SaveSlotIndex;
  readonly isActive: boolean;
  readonly isEmpty: boolean;
  readonly summary: string;
  readonly savedAtLabel: string;
}

/** Slot action callbacks wired by the composition root to platform/storage.ts. */
export interface SaveSlotCallbacks {
  readonly onSelectSlot: (slot: SaveSlotIndex) => void;
  readonly onResetSlot: (slot: SaveSlotIndex) => void;
  readonly onExportSlot: (slot: SaveSlotIndex) => void;
  readonly onImportSlot: (slot: SaveSlotIndex, rawJson: string) => boolean | string;
}

/** Save slots list view inside Settings. */
export interface SaveSlotsView {
  readonly element: HTMLDivElement;
  update(slots: readonly SaveSlotSummary[]): void;
  resetConfirmState(): void;
  destroy(): void;
}

const SLOT_INDICES: readonly SaveSlotIndex[] = [0, 1, 2];

interface SlotRowNodes {
  readonly slot: SaveSlotIndex;
  readonly item: HTMLLIElement;
  readonly badge: HTMLSpanElement;
  readonly summary: HTMLParagraphElement;
  readonly savedAt: HTMLSpanElement;
  readonly loadBtn: HTMLButtonElement;
  readonly exportBtn: HTMLButtonElement;
  readonly importBtn: HTMLButtonElement;
  readonly resetBtn: HTMLButtonElement;
}

interface SlotRowActions {
  readonly onSelect: (slot: SaveSlotIndex) => void;
  readonly onExport: (slot: SaveSlotIndex) => void;
  readonly onImport: (slot: SaveSlotIndex) => void;
  readonly onReset: (slot: SaveSlotIndex) => void;
}

function buildSlotRow(slot: SaveSlotIndex, actions: SlotRowActions): SlotRowNodes {
  const num = String(slot + 1);
  const item = el("li", "slot-row");
  const head = el("div", "slot-head");
  const title = el("span", "slot-title", `Slot ${num}`);
  const badge = el("span", "chip chip-accent", "Active");
  const savedAt = el("span", "slot-time");
  head.append(title, badge, el("span", "spacer"), savedAt);

  const summary = el("p", "slot-summary", "Empty slot");
  const actRow = el("div", "slot-actions");
  const loadBtn = button("btn btn-sm", "Load");
  const exportBtn = button("btn btn-sm btn-ghost", "Export");
  const importBtn = button("btn btn-sm btn-ghost", "Import");
  const resetBtn = button("btn btn-sm btn-danger", "Reset");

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

  actRow.append(loadBtn, exportBtn, importBtn, resetBtn);
  item.append(head, summary, actRow);
  return { slot, item, badge, summary, savedAt, loadBtn, exportBtn, importBtn, resetBtn };
}

function renderSlotRow(row: SlotRowNodes, data: SaveSlotSummary, confirmingReset: boolean): void {
  const num = String(row.slot + 1);
  writeAttr(row.item, "data-active", data.isActive ? "true" : null);
  writeHidden(row.badge, !data.isActive);
  writeText(row.summary, data.summary);
  writeText(row.savedAt, data.savedAtLabel);
  writeText(row.loadBtn, data.isActive ? "Active" : "Load");
  writeDisabled(row.loadBtn, data.isActive);
  writeDisabled(row.exportBtn, data.isEmpty);
  writeDisabled(row.resetBtn, data.isEmpty && !data.isActive);
  writeText(row.resetBtn, confirmingReset ? "Confirm?" : "Reset");
  writeAttr(
    row.resetBtn,
    "aria-label",
    confirmingReset ? `Confirm resetting save slot ${num}` : `Reset save slot ${num}`,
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
  importTarget: SaveSlotIndex;
  lastSlots: readonly SaveSlotSummary[];
  readonly fileInput: HTMLInputElement;
  readonly rerender: () => void;
}

function buildSlotActions(
  callbacks: SaveSlotCallbacks,
  onStatus: (message: string) => void,
  state: SlotsControllerState,
): SlotRowActions {
  return {
    onSelect(target) {
      state.confirmingSlot = null;
      callbacks.onSelectSlot(target);
      onStatus(`Switched to Slot ${String(target + 1)}.`);
    },
    onExport(target) {
      state.confirmingSlot = null;
      callbacks.onExportSlot(target);
      onStatus(`Exported Slot ${String(target + 1)}.`);
    },
    onImport(target) {
      state.confirmingSlot = null;
      state.importTarget = target;
      state.fileInput.click();
    },
    onReset(target) {
      if (state.confirmingSlot !== target) {
        state.confirmingSlot = target;
        state.rerender();
        onStatus(`Tap "Confirm?" again to wipe Slot ${String(target + 1)}.`);
        return;
      }
      state.confirmingSlot = null;
      callbacks.onResetSlot(target);
      onStatus(`Reset Slot ${String(target + 1)}.`);
    },
  };
}

function importOutcomeMessage(slot: SaveSlotIndex, outcome: boolean | string): string {
  if (outcome === true) return `Imported save into Slot ${String(slot + 1)}.`;
  return typeof outcome === "string" ? outcome : "Could not import save file.";
}

function renderAllSlotRows(rows: readonly SlotRowNodes[], state: SlotsControllerState): void {
  for (const row of rows) {
    const data = state.lastSlots.find((s) => s.slot === row.slot);
    if (data) renderSlotRow(row, data, state.confirmingSlot === row.slot);
  }
}

function createSlotsState(
  callbacks: SaveSlotCallbacks,
  onStatus: (message: string) => void,
  getRows: () => readonly SlotRowNodes[],
): SlotsControllerState {
  const state: SlotsControllerState = {
    confirmingSlot: null,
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
      renderAllSlotRows(getRows(), state);
    },
  };
  return state;
}

/** Creates the 3-slot save manager for the Settings modal. */
export function createSaveSlotsView(
  callbacks: SaveSlotCallbacks,
  onStatus: (message: string) => void,
): SaveSlotsView {
  const element = el("div", "slot-wrap");
  const list = el("ul", "slot-list");
  let rows: readonly SlotRowNodes[] = [];
  const state = createSlotsState(callbacks, onStatus, () => rows);
  const actions = buildSlotActions(callbacks, onStatus, state);
  rows = SLOT_INDICES.map((slot) => buildSlotRow(slot, actions));
  list.append(...rows.map((r) => r.item));
  element.append(list, state.fileInput);
  return {
    element,
    update(slots) {
      state.lastSlots = slots;
      state.rerender();
    },
    resetConfirmState() {
      state.confirmingSlot = null;
      state.rerender();
    },
    destroy() {
      element.remove();
    },
  };
}
