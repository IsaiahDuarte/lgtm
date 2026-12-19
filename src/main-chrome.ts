import type { GameState } from "./core/state";
import type { AudioEngine } from "./platform/audio-engine";
import { MUSIC_TRACK_OPTIONS } from "./platform/audio-music-types";
import type { MusicEngine } from "./platform/audio-music-types";
import type {
  DevicePreferences,
  SaveSlotId,
  SlotListItem,
  StorageAdapter,
} from "./platform/storage";
import type { GameShell } from "./shell/game-loop";
import type { OfflineCatchUpSummary } from "./shell/offline";
import {
  buildMusicCallbacks,
  createPrefApplier,
  highContrastCallback,
  readHighContrast,
} from "./main-prefs";
import type { Announcer } from "./ui/announcer";
import { prefersReducedMotion } from "./ui/document-prefs";
import { button, el, icon, writeText } from "./ui/dom";
import { formatDollars, formatNumber } from "./ui/format";
import { CAREER_LABELS } from "./ui/labels";
import { offlineToast } from "./ui/notice-model";
import type { NoticeSlotView } from "./ui/notice-slot";
import { openOfflineSummaryOnce } from "./ui/offline-summary";
import { buildOfflineSummaryModel, legacyOfflineToastText } from "./ui/offline-summary-model";
import type {
  SaveSlotIndex,
  SaveSlotSummary,
  SettingsCallbacks,
  SettingsSnapshot,
} from "./ui/settings-modal";

const REVOKE_DELAY_MS = 1000;
const IDX_TO_SLOT: Readonly<Record<SaveSlotIndex, SaveSlotId>> = { 0: 1, 1: 2, 2: 3 };
const SLOT_TO_IDX: Readonly<Record<SaveSlotId, SaveSlotIndex>> = { 1: 0, 2: 1, 3: 2 };
function downloadJson(filename: string, payload: string): void {
  const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
  const link = el("a");
  link.href = url;
  link.download = filename;
  link.click();
  // Safari and Firefox start the download asynchronously; revoking immediately can cancel it.
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOKE_DELAY_MS);
}
function formatRunSummary(
  act: number,
  careerLevel: GameState["clock"]["careerLevel"],
  dollars: number,
  ticketsShipped: number,
): string {
  return `Act ${String(act)} · ${CAREER_LABELS[careerLevel]} · ${formatDollars(dollars)} · ${formatNumber(ticketsShipped)} shipped`;
}
function describeSlot(item: SlotListItem, active: SaveSlotId, live: GameState): SaveSlotSummary {
  const isActive = item.slot === active;
  const slot = SLOT_TO_IDX[item.slot];
  if (item.status === "ok") {
    const { act, careerLevel, dollars, ticketsShipped, savedAt } = item.summary;
    const summary = formatRunSummary(act, careerLevel, dollars, ticketsShipped);
    return {
      slot,
      isActive,
      isEmpty: false,
      summary,
      savedAtLabel: new Date(savedAt).toLocaleString(),
    };
  }
  if (item.status === "corrupt") {
    const summary = "Corrupt save (backup kept)";
    return { slot, isActive, isEmpty: false, summary, savedAtLabel: "Locked" };
  }
  if (isActive && item.status === "empty") {
    const summary = formatRunSummary(
      live.clock.act,
      live.clock.careerLevel,
      live.currencies.dollars,
      live.stats.ticketsShipped,
    );
    return { slot, isActive: true, isEmpty: false, summary, savedAtLabel: "Active" };
  }
  return { slot, isActive, isEmpty: true, summary: "Empty slot", savedAtLabel: "" };
}
function readSettingsSnapshot(shell: GameShell): SettingsSnapshot {
  const p = shell.getPreferences();
  const [active, live] = [shell.getActiveSlot(), shell.getState()];
  return {
    theme: p.theme,
    uncensoredChat: p.uncensoredChat,
    reducedMotion: p.reducedMotion,
    largeText: p.textScale === "large",
    highContrast: readHighContrast(),
    keyboardVolume: p.keyboardVolume,
    sfxVolume: p.sfxVolume,
    musicVolume: p.musicVolume,
    musicTrack: p.musicTrack,
    musicTrackOptions: MUSIC_TRACK_OPTIONS,
    haptics: p.haptics,
    keyboardShortcuts: p.keyboardShortcuts,
    slots: shell.listSlots().map((item) => describeSlot(item, active, live)),
  };
}
function readSlotExportJson(shell: GameShell, storage: StorageAdapter, id: SaveSlotId) {
  if (id === shell.getActiveSlot()) return shell.exportActiveSlot();
  const read = storage.readSlot(id);
  return read.ok && read.value !== null
    ? storage.exportSlotJson(read.value.state, read.value.savedAt)
    : null;
}
function buildSlotActions(shell: GameShell, storage: StorageAdapter) {
  return {
    onSelectSlot: (idx: SaveSlotIndex): void => {
      shell.switchSlot(IDX_TO_SLOT[idx]);
    },
    onResetSlot: (idx: SaveSlotIndex): void => {
      shell.resetSlot(IDX_TO_SLOT[idx]);
    },
    onExportSlot: (idx: SaveSlotIndex): void => {
      const id = IDX_TO_SLOT[idx];
      const raw = readSlotExportJson(shell, storage, id);
      if (raw !== null) downloadJson(`lgtm-slot-${String(id)}.json`, raw);
    },
    onImportSlot: (idx: SaveSlotIndex, rawJson: string): boolean | string => {
      const id = IDX_TO_SLOT[idx];
      const res =
        id === shell.getActiveSlot()
          ? shell.importIntoActiveSlot(rawJson)
          : storage.importSlotJson(id, rawJson);
      return res.ok ? true : res.error.message;
    },
  };
}
export interface SettingsHelpCallbacks {
  readonly onOpenHelp?: ((opener: HTMLElement | null) => void) | undefined;
  readonly onOpenShortcuts?: ((opener: HTMLElement | null) => void) | undefined;
  readonly onAnnounce?: ((text: string) => void) | undefined;
}
/** Wires Settings modal callbacks to shell preferences, audio engine, slots, and playtest export. */
export function buildSettingsCallbacks(
  shell: GameShell,
  storage: StorageAdapter,
  audio: AudioEngine,
  music: MusicEngine,
  rerender: () => void,
  help: SettingsHelpCallbacks = {},
): SettingsCallbacks {
  const apply = createPrefApplier(shell, audio, music, rerender);
  const pref =
    <K extends keyof DevicePreferences>(key: K) =>
    (value: DevicePreferences[K]): void => {
      apply({ [key]: value });
    };
  return {
    getSnapshot: () => readSettingsSnapshot(shell),
    onThemeChange: pref("theme"),
    onUncensoredChange: pref("uncensoredChat"),
    onReducedMotionChange: pref("reducedMotion"),
    onLargeTextChange: (large) => {
      apply({ textScale: large ? "large" : "normal" });
    },
    onHighContrastChange: highContrastCallback(shell, rerender),
    onKeyboardVolumeChange: pref("keyboardVolume"),
    onSfxVolumeChange: pref("sfxVolume"),
    ...buildMusicCallbacks(music, apply),
    onHapticsChange: pref("haptics"),
    onKeyboardShortcutsChange: pref("keyboardShortcuts"),
    ...buildSlotActions(shell, storage),
    onExportPlaytestLog: () => {
      downloadJson("lgtm-playtest-log.json", shell.exportPlaytestLog());
    },
    onOpenHelp: help.onOpenHelp,
    onOpenShortcuts: help.onOpenShortcuts,
    onAnnounce: help.onAnnounce,
  };
}
function appendNoticeToast(
  stack: HTMLElement,
  title: string,
  body: string,
  onOpenSettings: () => void,
  onDismiss: (openedSettings: boolean) => void,
): void {
  const card = el("div", "toast is-persistent");
  card.setAttribute("role", "status");
  const txt = el("div", "toast-txt");
  txt.append(el("p", "toast-title", title), el("p", "toast-body", body));
  const dismiss = (openedSettings: boolean): void => {
    card.remove();
    onDismiss(openedSettings);
  };
  const actionBtn = button("btn btn-sm", "Settings");
  actionBtn.addEventListener("click", () => {
    onOpenSettings();
    dismiss(true);
  });
  const closeBtn = button("icon-btn toast-close");
  closeBtn.setAttribute("aria-label", "Dismiss notification");
  closeBtn.append(icon("x", "icon-sm"));
  closeBtn.addEventListener("click", () => {
    dismiss(false);
  });
  card.append(icon("alert", "toast-icon"), txt, actionBtn, closeBtn);
  stack.append(card);
}
/** Creates the auxiliary notice/debug layer mounted above the layout without blocking gameplay. */
export function createNoticeLayer(debugOverlay: boolean) {
  const layer = el("div", "event-layer");
  const stack = el("div", "toast-stack");
  const debugPill = debugOverlay ? el("div", "warning-pill mono") : null;
  if (debugPill) {
    debugPill.setAttribute("role", "status");
    stack.append(debugPill);
  }
  layer.append(stack);
  return { layer, stack, debugPill };
}
/** Updates the dev-only `?debug=1` live overlay pill using guarded DOM writes. */
export function updateDebugPill(pill: HTMLDivElement | null, shell: GameShell): void {
  if (!pill) return;
  const s = shell.getDebugSnapshot();
  writeText(
    pill,
    `tick ${String(s.tickCount)} · ${s.avgStepMs.toFixed(2)}ms · dead ${s.deadTimePct.toFixed(1)}% · rng ${String(s.rngCounter)}`,
  );
}
/** Where boot notices go: the corrupt-save card stack, and the Notification Slot for catch-up. */
export interface BootNoticeTargets {
  readonly stack: HTMLElement;
  readonly slot: Pick<NoticeSlotView, "pushToast">;
  readonly showOfflineSummary?: (summary: OfflineCatchUpSummary) => boolean;
}
function surfaceOfflineNotice(
  shell: GameShell,
  targets: BootNoticeTargets,
  announcer: Announcer,
): void {
  const offline = shell.getOfflineSummary();
  if (offline === null) return;
  const onShown = (hero: string): void => {
    announcer.announce(`While you were gone: ${hero}`);
  };
  if (targets.showOfflineSummary?.(offline) === true) {
    if (offline.agent != null) onShown(buildOfflineSummaryModel(offline, offline.agent).heroSpoken);
    return;
  }
  const isReducedMotion = () => shell.getPreferences().reducedMotion || prefersReducedMotion();
  if (openOfflineSummaryOnce(offline, { isReducedMotion, onShown })) return;
  const summary = legacyOfflineToastText(offline);
  targets.slot.pushToast(offlineToast(summary));
  announcer.announce(`While you were away: ${summary}`);
}
type DialogWaiter = (run: () => void) => void;
/** Coordinates boot notice ordering so Offline Summary never buries a corrupt-save warning. */
export function createBootNoticeOrder(hasCorruptWarning: boolean, onShowOffline: () => void) {
  let flushed = false;
  const flush = (): void => {
    if (flushed) return;
    flushed = true;
    onShowOffline();
  };
  if (!hasCorruptWarning) flush();
  return {
    onCorruptDismissed(openedSettings: boolean, waitDialog?: DialogWaiter): void {
      if (openedSettings && waitDialog) waitDialog(flush);
      else flush();
    },
  };
}
function waitForOpenDialogClose(run: () => void): void {
  const openDialog = document.querySelector<HTMLDialogElement>("dialog[open]");
  if (!openDialog) run();
  else openDialog.addEventListener("close", run, { once: true });
}
/** Surfaces non-destructive corrupt-save recovery and offline catch-up notices on boot. */
export function surfaceBootNotices(
  shell: GameShell,
  targets: BootNoticeTargets,
  announcer: Announcer,
  onOpenSettings: () => void,
): void {
  const corrupt = shell.getCorruptSaveNotice();
  const order = createBootNoticeOrder(corrupt !== null, () => {
    surfaceOfflineNotice(shell, targets, announcer);
  });
  if (corrupt === null) return;
  const body = "Backup kept. Open Settings to switch, import, or reset.";
  appendNoticeToast(
    targets.stack,
    `Slot ${String(corrupt.slot)} save could not be read`,
    body,
    onOpenSettings,
    (opened) => {
      order.onCorruptDismissed(opened, waitForOpenDialogClose);
    },
  );
  announcer.announce(`Save slot ${String(corrupt.slot)} could not be read. ${body}`, "assertive");
}
