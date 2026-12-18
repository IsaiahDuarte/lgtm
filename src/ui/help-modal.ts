/**
 * On-demand `?` Help / "How to Play" modal (`dialog.modal.help-modal`): five scannable sections
 * (Core loop, How to spot bugs, Currencies & career, Events & minigames, Controls & shortcuts; copy
 * in help-content.ts) and an optional `?` keyboard shortcut.
 */
import { button, el, icon, shouldIgnoreShortcut } from "./dom";
import { HELP_SECTIONS, SHORTCUT_ITEMS } from "./help-content";
import type { GuideSection } from "./help-content";

export interface HelpModalOptions {
  readonly bindShortcut?: boolean | undefined;
}

export interface HelpModalView {
  readonly element: HTMLDialogElement;
  open(opener?: HTMLElement | null): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

function buildGuideSection({ heading, items }: GuideSection): HTMLElement {
  const sec = el("section", "help-sec");
  const list = el("ul", "help-list");
  for (const item of items) {
    const li = el("li", "help-item");
    const glyphCls = item.glyphClass ? `help-glyph ${item.glyphClass}` : "help-glyph";
    li.append(el("span", glyphCls, item.glyph), el("span", "", item.text));
    list.append(li);
  }
  sec.append(el("h3", "help-sec-h", heading), list);
  return sec;
}

function buildShortcutsSection(): HTMLElement {
  const sec = el("section", "help-sec");
  const list = el("ul", "help-keys");
  for (const item of SHORTCUT_ITEMS) {
    const li = el("li", "help-key-row");
    li.append(el("kbd", "help-kbd", item.key), el("span", "", item.label));
    list.append(li);
  }
  sec.append(el("h3", "help-sec-h", "Controls & shortcuts"), list);
  return sec;
}

function buildHeader(onClose: () => void): {
  readonly head: HTMLElement;
  readonly closeBtn: HTMLButtonElement;
} {
  const head = el("header", "modal-head");
  const title = el("h2", "modal-title", "How to Play");
  title.id = "help-modal-title";
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close help");
  closeBtn.append(icon("x"));
  closeBtn.addEventListener("click", onClose);
  head.append(icon("lgtm-mark", "help-mark"), title, el("span", "spacer"), closeBtn);
  return { head, closeBtn };
}

class HelpModalController implements HelpModalView {
  readonly element = el("dialog", "modal help-modal");
  private readonly closeBtn: HTMLButtonElement;
  private readonly bindShortcut: boolean;
  private opener: HTMLElement | null = null;

  constructor(private readonly options: HelpModalOptions) {
    this.element.setAttribute("aria-labelledby", "help-modal-title");
    this.bindShortcut = options.bindShortcut !== false;
    const { head, closeBtn } = buildHeader(() => {
      this.close();
    });
    this.closeBtn = closeBtn;
    this.element.append(head, this.buildBody());
    this.element.addEventListener("click", this.onBackdropClick);
    this.element.addEventListener("close", this.onCloseEvent);
    if (this.bindShortcut) document.addEventListener("keydown", this.onKeyDown);
  }

  open(targetOpener: HTMLElement | null = null): void {
    if (this.element.open || !this.element.isConnected) return;
    this.opener = targetOpener;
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
    this.element.removeEventListener("click", this.onBackdropClick);
    this.element.removeEventListener("close", this.onCloseEvent);
    if (this.bindShortcut) document.removeEventListener("keydown", this.onKeyDown);
    this.close();
    this.element.remove();
  }

  private buildBody(): HTMLDivElement {
    const body = el("div", "modal-body help-body");
    const gotItBtn = button("btn btn-primary", "Back to coding");
    gotItBtn.addEventListener("click", () => {
      this.close();
    });
    const foot = el("div", "help-foot");
    foot.append(gotItBtn);
    body.append(...HELP_SECTIONS.map(buildGuideSection), buildShortcutsSection(), foot);
    return body;
  }

  private readonly onBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.element) this.close();
  };

  private readonly onCloseEvent = (): void => {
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

/** Creates the on-demand `?` Help / "How to Play" modal dialog. */
export function createHelpModal(options: HelpModalOptions = {}): HelpModalView {
  return new HelpModalController(options);
}
