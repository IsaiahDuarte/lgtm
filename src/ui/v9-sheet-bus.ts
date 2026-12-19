/**
 * Lightweight runtime bridge registering V9 overlay openers and keyboard shortcut actions from
 * `main-v6-overlays.ts` so UI controls (Era 2 Seats row, `nav-shortcuts.ts`) can trigger them
 * cleanly without widening unrelated composition seams.
 */

export interface V9OverlayHandlers {
  readonly openSeatSheet: (seatId: string, opener?: HTMLElement | null) => void;
  readonly openPlaybooksSheet: (opener?: HTMLElement | null) => void;
  readonly openOkrModal: (opener?: HTMLElement | null) => void;
  readonly togglePromptLatch: () => boolean;
  readonly batchSkim: () => boolean;
}

let activeHandlers: V9OverlayHandlers | null = null;

/** Registers the active V9 overlay handlers and returns a cleanup callback. */
export function registerV9OverlayHandlers(handlers: V9OverlayHandlers): () => void {
  activeHandlers = handlers;
  return () => {
    if (activeHandlers === handlers) activeHandlers = null;
  };
}

/** Opens the V9 Seat Assignment Sheet if registered. */
export function openSeatSheetViaBus(seatId: string, opener?: HTMLElement | null): void {
  activeHandlers?.openSeatSheet(seatId, opener);
}

/** Triggers Prompt Latch toggle via registered V9 shortcut handler. */
export function triggerPromptLatchViaBus(): boolean {
  return activeHandlers?.togglePromptLatch() ?? false;
}

/** Triggers Batch Skim via registered V9 shortcut handler. */
export function triggerBatchSkimViaBus(): boolean {
  return activeHandlers?.batchSkim() ?? false;
}
