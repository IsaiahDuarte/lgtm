/**
 * Single document-level keyboard shortcut router for v5 Desks navigation (§4.5):
 *  - `1`–`4`: Code · Upgrades · Squawk · Career (suppressed during event takeovers)
 *  - `?`: toggle Guide (also allowed while Guide itself is open)
 *  - `,`: open Settings
 *  - `Esc` (capture phase): open dialog (native) > Career badge detail > phone side view > takeover
 */
import type { AppView, SideTab } from "./nav-model";
import { navShortcut } from "./nav-model";
import { triggerBatchSkimViaBus, triggerPromptLatchViaBus } from "./v9-sheet-bus";

export interface NavShortcutsDeps {
  readonly currentView: () => AppView;
  readonly isDesktop: () => boolean;
  readonly isTakeover: () => boolean;
  readonly isHelpOpen: () => boolean;
  readonly showView: (view: AppView) => void;
  readonly selectSide: (tab: SideTab, focus: boolean) => void;
  readonly focusCode: () => void;
  readonly toggleHelp: () => void;
  readonly openSettings: () => void;
  readonly careerBack: () => boolean;
  readonly cycleModel?: () => boolean;
  readonly togglePromptLatch?: () => boolean;
  readonly batchSkim?: () => boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function shouldSkipNavKey(event: KeyboardEvent): boolean {
  if (document.documentElement.dataset["shortcuts"] === "off") return true;
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return true;
  return isEditableTarget(event.target);
}

function handleEscapeCapture(event: KeyboardEvent, deps: NavShortcutsDeps): void {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  if (document.querySelector("dialog[open]") !== null) return;
  if (deps.careerBack()) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (!deps.isDesktop() && deps.currentView() !== "code") {
    event.preventDefault();
    event.stopPropagation();
    deps.showView("code");
  }
}

function handleGameplayKey(event: KeyboardEvent, deps: NavShortcutsDeps): boolean {
  const lower = event.key.toLowerCase();
  if (lower !== "m" && lower !== "l" && lower !== "q") return false;
  if (document.querySelector("dialog[open]") !== null || deps.isTakeover()) return true;
  if (lower === "m" && !event.shiftKey) {
    if (deps.cycleModel?.() === true) event.preventDefault();
    return true;
  }
  if (lower === "l" && !event.shiftKey) {
    const run = deps.togglePromptLatch ?? triggerPromptLatchViaBus;
    if (run()) event.preventDefault();
    return true;
  }
  if (lower === "q" && event.shiftKey) {
    const run = deps.batchSkim ?? triggerBatchSkimViaBus;
    if (run()) event.preventDefault();
    return true;
  }
  return false;
}

function handleNavKey(event: KeyboardEvent, deps: NavShortcutsDeps): void {
  if (event.defaultPrevented || shouldSkipNavKey(event)) return;
  if (handleGameplayKey(event, deps)) return;
  const target = navShortcut(event.key);
  if (target === null) return;
  if (target === "help") {
    const openDialog = document.querySelector("dialog[open]");
    if (openDialog !== null && !deps.isHelpOpen()) return;
    event.preventDefault();
    deps.toggleHelp();
    return;
  }
  if (document.querySelector("dialog[open]") !== null) return;
  if (target === "settings") {
    event.preventDefault();
    deps.openSettings();
    return;
  }
  if (deps.isTakeover()) return;
  event.preventDefault();
  if (target === "code") {
    if (deps.isDesktop()) deps.focusCode();
    else deps.showView("code");
    return;
  }
  if (deps.isDesktop()) deps.selectSide(target, true);
  else deps.showView(target);
}

/** Binds global nav shortcuts + capture-phase Esc layering. Returns an unbind function. */
export function bindNavShortcuts(deps: NavShortcutsDeps): () => void {
  const onCapture = (event: KeyboardEvent): void => {
    handleEscapeCapture(event, deps);
  };
  const onBubble = (event: KeyboardEvent): void => {
    handleNavKey(event, deps);
  };
  document.addEventListener("keydown", onCapture, true);
  document.addEventListener("keydown", onBubble);
  return () => {
    document.removeEventListener("keydown", onCapture, true);
    document.removeEventListener("keydown", onBubble);
  };
}
