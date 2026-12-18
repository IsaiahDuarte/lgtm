/**
 * On-demand `?` Guide / "How to play" modal (`dialog.modal.help-modal.is-sheet`):
 * 4 flat-chrome ARIA tabs via `tablist.ts` (`Basics` · `Bugs` · `Economy` · `Keys`),
 * a UI-only 6-step walkthrough replay carousel (`guide-walkthrough.ts`), and a full-screen
 * sheet with sticky footer below 40rem. Shortcut binding defaults to false (`nav-shortcuts.ts`).
 */
import { button, el, icon, shouldIgnoreShortcut, writeHidden, writeText } from "./dom";
import { buildGuidePanels, type GuidePanelsBundle } from "./guide-panels";
import { createWalkthrough, type WalkthroughView } from "./guide-walkthrough";
import { GUIDE_TABS, type GuideTabId } from "./help-content";
import { buildTablist, type TablistView, type TabSpec } from "./tablist";

export type { GuideTabId } from "./help-content";

export interface HelpModalOptions {
  readonly bindShortcut?: boolean | undefined;
  readonly onOpenShortcutsSettings?: ((opener: HTMLElement | null) => void) | undefined;
  readonly canResetHints?: (() => boolean) | undefined;
  readonly onResetHints?: (() => void) | undefined;
  readonly announce?: ((text: string) => void) | undefined;
}

export interface HelpModalView {
  readonly element: HTMLDialogElement;
  open(opener?: HTMLElement | null, tab?: GuideTabId): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

const DEFAULT_TITLE = "How to play";

function buildChrome(onClose: () => void) {
  const head = el("header", "modal-head");
  const title = el("h2", "modal-title", DEFAULT_TITLE);
  title.id = "help-modal-title";
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close help");
  closeBtn.append(icon("x"));
  closeBtn.addEventListener("click", onClose);
  head.append(icon("lgtm-mark", "help-mark brand-mark"), title, el("span", "spacer"), closeBtn);

  const foot = el("footer", "modal-foot");
  const doneBtn = button("tactile-btn", "Back to coding");
  doneBtn.addEventListener("click", onClose);
  foot.append(doneBtn);
  return { head, title, closeBtn, foot };
}

function buildGuideTablist(onSelect: (id: GuideTabId) => void): TablistView<GuideTabId> {
  const specs = GUIDE_TABS.map((t): TabSpec<GuideTabId> => ({
    id: t.id,
    label: t.label,
    panelId: `guide-panel-${t.id}`,
  }));
  const [first, ...rest] = specs;
  if (!first) throw new Error("GUIDE_TABS must not be empty");
  return buildTablist<GuideTabId>({
    label: "Guide sections",
    idPrefix: "guide-tab",
    className: "modal-tabs guide-tabs",
    tabClass: "guide-tab",
    initialId: "basics",
    tabs: [first, ...rest],
    onSelect: (id) => {
      onSelect(id);
    },
  });
}

class HelpModalController implements HelpModalView {
  readonly element = el("dialog", "modal help-modal is-sheet");
  private readonly titleEl: HTMLHeadingElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly tablist: TablistView<GuideTabId>;
  private readonly bundle: GuidePanelsBundle;
  private readonly walkthrough: WalkthroughView;
  private readonly bindShortcut: boolean;
  private activeTab: GuideTabId = "basics";
  private opener: HTMLElement | null = null;

  constructor(private readonly options: HelpModalOptions) {
    this.element.setAttribute("aria-labelledby", "help-modal-title");
    this.bindShortcut = options.bindShortcut === true;
    const chrome = buildChrome(() => {
      this.close();
    });
    this.titleEl = chrome.title;
    this.closeBtn = chrome.closeBtn;
    this.tablist = buildGuideTablist((id) => {
      this.selectTab(id);
    });
    this.bundle = buildGuidePanels(
      () => {
        this.enterWalkthrough();
      },
      () => {
        this.openShortcutsSettings();
      },
      () => {
        this.resetInGameHints();
      },
    );
    this.walkthrough = createWalkthrough({
      onExit: () => {
        this.exitWalkthrough();
      },
      onTitleChange: (nextTitle) => {
        writeText(this.titleEl, nextTitle);
      },
      announce: options.announce,
    });
    const body = el("div", "modal-body guide-body");
    body.append(...this.bundle.panels.values(), this.walkthrough.element);
    this.element.append(chrome.head, this.tablist.element, body, chrome.foot);
    this.selectTab("basics");
    this.bindEvents();
  }

  open(targetOpener: HTMLElement | null = null, tab?: GuideTabId): void {
    if (this.element.open || !this.element.isConnected) return;
    this.opener = targetOpener;
    this.exitWalkthrough();
    this.selectTab(tab ?? this.activeTab);
    this.bundle.syncShortcutsState();
    this.bundle.syncResetHints(this.options.canResetHints?.() ?? false);
    this.element.showModal();
    this.closeBtn.focus();
  }

  close(): void {
    if (this.element.open) this.element.close();
  }

  isOpen(): boolean {
    return this.element.open;
  }

  destroy(): void {
    this.tablist.destroy();
    this.walkthrough.destroy();
    this.element.removeEventListener("click", this.onBackdropClick);
    this.element.removeEventListener("close", this.onCloseEvent);
    if (this.bindShortcut) document.removeEventListener("keydown", this.onKeyDown);
    this.close();
    this.element.remove();
  }

  private bindEvents(): void {
    this.element.addEventListener("click", this.onBackdropClick);
    this.element.addEventListener("close", this.onCloseEvent);
    if (this.bindShortcut) document.addEventListener("keydown", this.onKeyDown);
  }

  private openShortcutsSettings(): void {
    const returnFocus = this.opener;
    this.opener = null;
    this.close();
    this.options.onOpenShortcutsSettings?.(returnFocus);
  }

  private resetInGameHints(): void {
    this.options.onResetHints?.();
    this.options.announce?.("In-game tutorial hints re-enabled.");
    this.close();
  }

  private selectTab(id: GuideTabId): void {
    this.activeTab = id;
    this.tablist.select(id, false);
    for (const [panelId, node] of this.bundle.panels) writeHidden(node, panelId !== id);
    if (id === "keys") this.bundle.syncShortcutsState();
  }

  private enterWalkthrough(): void {
    writeHidden(this.tablist.element, true);
    for (const node of this.bundle.panels.values()) writeHidden(node, true);
    this.walkthrough.start();
  }

  private exitWalkthrough(): void {
    this.walkthrough.stop();
    writeText(this.titleEl, DEFAULT_TITLE);
    writeHidden(this.tablist.element, false);
    this.selectTab(this.activeTab);
  }

  private readonly onBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.element) this.close();
  };

  private readonly onCloseEvent = (): void => {
    this.exitWalkthrough();
    if (this.opener?.isConnected) this.opener.focus();
    this.opener = null;
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "?" || shouldIgnoreShortcut(event)) return;
    if (this.element.open || document.querySelector("dialog[open]") !== null) return;
    event.preventDefault();
    const active = document.activeElement;
    this.open(active instanceof HTMLElement ? active : null);
  };
}

/** Creates the 4-tab Guide / "How to play" modal dialog (`dialog.modal.help-modal.is-sheet`). */
export function createHelpModal(options: HelpModalOptions = {}): HelpModalView {
  return new HelpModalController(options);
}
