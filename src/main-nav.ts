/**
 * Composition-root shortcut binding (`bindNavShortcuts`) bridging AppNav, Help/Guide, Settings,
 * Career detail back-out, and event-takeover suppression.
 */
import type { AppNavView } from "./ui/app-nav";
import type { HelpModalView } from "./ui/help-modal";
import { bindNavShortcuts } from "./ui/nav-shortcuts";

export interface AppNavShortcutWiring {
  readonly nav: AppNavView;
  readonly appEl: HTMLElement;
  readonly helpModal: HelpModalView;
  readonly openSettings: (opener?: HTMLElement | null) => void;
  readonly careerBack: () => boolean;
}

/** Wires `1`-`4`, `?`, `,`, and capture-phase `Esc` layering to the mounted views. */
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
  });
}
