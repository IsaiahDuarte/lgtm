/**
 * Composition-root shortcut binding (`bindNavShortcuts`) bridging AppNav, Help/Guide, Settings,
 * Career detail back-out, `M` model-tier cycling, and event-takeover suppression.
 */
import type { ModelId } from "./core/domain-types";
import { getTierSnapshot } from "./core/selectors/tier-selectors";
import type { GameState } from "./core/state";
import type { GameShell } from "./shell/game-loop";
import type { AppNavView } from "./ui/app-nav";
import type { HelpModalView } from "./ui/help-modal";
import { bindNavShortcuts } from "./ui/nav-shortcuts";

export interface AppNavShortcutWiring {
  readonly nav: AppNavView;
  readonly appEl: HTMLElement;
  readonly helpModal: HelpModalView;
  readonly openSettings: (opener?: HTMLElement | null) => void;
  readonly careerBack: () => boolean;
  readonly shell?: Pick<GameShell, "getState" | "dispatch">;
}

/** Returns the next unlocked model ID in tier order for the `M` shortcut, or null when locked/single. */
export function nextUnlockedModelId(state: GameState): ModelId | null {
  const snap = getTierSnapshot(state);
  if (snap.unlocked.length < 2 || snap.current.isFinaleMax) return null;
  const idx = snap.unlocked.findIndex((opt) => opt.selected);
  return snap.unlocked[(idx + 1) % snap.unlocked.length]?.modelId ?? null;
}

/** Wires `1`-`4`, `M`, `?`, `,`, and capture-phase `Esc` layering to the mounted views. */
export function wireAppNavShortcuts(deps: AppNavShortcutWiring): () => void {
  return bindNavShortcuts({
    currentView: () => deps.nav.current(),
    isDesktop: () => deps.nav.isDesktop(),
    isTakeover: () => Boolean(deps.appEl.dataset["takeover"]),
    isHelpOpen: () => deps.helpModal.isOpen(),
    showView: (view) => {
      deps.nav.show(view, null);
    },
    selectSide: (tab, focus) => {
      deps.nav.selectSide(tab, focus);
    },
    focusCode: () => {
      deps.appEl.querySelector<HTMLButtonElement>("button.dock-primary")?.focus();
    },
    toggleHelp: () => {
      if (deps.helpModal.isOpen()) {
        deps.helpModal.close();
        return;
      }
      const active = document.activeElement;
      deps.helpModal.open(active instanceof HTMLElement ? active : null);
    },
    openSettings: () => {
      const active = document.activeElement;
      deps.openSettings(active instanceof HTMLElement ? active : null);
    },
    careerBack: deps.careerBack,
    cycleModel: () => {
      if (deps.shell === undefined) return false;
      const modelId = nextUnlockedModelId(deps.shell.getState());
      if (modelId === null) return false;
      deps.shell.dispatch({ type: "SelectModel", modelId });
      return true;
    },
  });
}
