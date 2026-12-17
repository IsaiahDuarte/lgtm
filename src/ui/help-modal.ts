/**
 * On-demand `?` Help / "How to Play" modal (`dialog.modal.help-modal`).
 * 4 scannable sections (Core Loop, Currencies, LGTM vs AI Review vs Eagle Eye & Incidents,
 * Controls & Shortcuts) plus a "Replay guided tips" button and optional `?` keyboard shortcut.
 */
import { button, el, icon, shouldIgnoreShortcut } from "./dom";

export interface HelpModalOptions {
  readonly onReplayTutorial?: (() => void) | undefined;
  readonly bindShortcut?: boolean | undefined;
}

export interface HelpModalView {
  readonly element: HTMLDialogElement;
  open(opener?: HTMLElement | null): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

interface GuideItem {
  readonly glyph: string;
  readonly glyphClass?: string;
  readonly text: string;
}

const CORE_LOOP_ITEMS: readonly GuideItem[] = [
  { glyph: "1", text: "Prompt Code (Space) — spend tokens so Quill streams a TypeScript diff." },
  {
    glyph: "2",
    text: "Judge the hunk — click LGTM to ship fast (+$), AI Review (R) to scan (+XP), or tap a buggy line free.",
  },
  { glyph: "3", text: "Commit & Open PR — land all ticket changes and merge to ship to users." },
  {
    glyph: "4",
    text: "Scale up — real users generate passive $/min to buy Tools, faster AI models, and automation.",
  },
];

const CURRENCY_ITEMS: readonly GuideItem[] = [
  {
    glyph: "$",
    glyphClass: "help-glyph-usd",
    text: "Budget — earned on LGTM clicks and passive $/min from users. Buys Tools & AI models.",
  },
  {
    glyph: "◆",
    glyphClass: "help-glyph-tokens",
    text: "Tokens — spent to Prompt Code and run AI Review. Refill automatically over time.",
  },
  {
    glyph: "XP",
    glyphClass: "help-glyph-xp",
    text: "Experience — earned by catching bugs, reviewing cleanly, and shipping tickets. Buys Skills.",
  },
  {
    glyph: "L",
    glyphClass: "help-glyph-lessons",
    text: "Lessons — earned from production incident postmortems. Buys permanent Practices.",
  },
  {
    glyph: "Users",
    glyphClass: "help-glyph-users",
    text: "Users / Cap — users drive ARR and $/min. Expand server capacity before overload cuts income.",
  },
];

const MECHANIC_ITEMS: readonly GuideItem[] = [
  {
    glyph: "LGTM",
    text: "Instant payout (+$) and fastest flow, but unreviewed bugs can slip into CI or production.",
  },
  {
    glyph: "Review",
    text: "AI Review (R) spends 1 token to scan the hunk automatically and catch bugs for +XP.",
  },
  {
    glyph: "Eagle",
    text: "Eagle Eye — tap a suspicious line directly in the diff for free to spot bugs and chain streaks.",
  },
  {
    glyph: "Flow",
    text: "Coffee Flow mug charges as you ship; activate at 100% for 3× stream speed and half token cost.",
  },
  {
    glyph: "Sev",
    text: "Incidents — match 3 root-cause log lines fast (S–C MTTR tier) and choose a fix to earn Lessons.",
  },
];

const SHORTCUT_ITEMS: readonly { readonly key: string; readonly label: string }[] = [
  { key: "Space", label: "Primary dock action (hold to keep prompting)" },
  { key: "R", label: "Run AI Review scan on active hunk" },
  { key: "?", label: "Open this How to Play guide" },
  { key: "Esc", label: "Close modal or return from detail view" },
];

function buildGuideSection(heading: string, items: readonly GuideItem[]): HTMLElement {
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
  head.append(icon("help"), title, el("span", "spacer"), closeBtn);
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
    const replayBtn = button("btn", "Replay guided tips");
    replayBtn.addEventListener("click", () => {
      this.close();
      this.options.onReplayTutorial?.();
    });
    const gotItBtn = button("btn btn-primary", "Back to coding");
    gotItBtn.addEventListener("click", () => {
      this.close();
    });
    const foot = el("div", "help-foot");
    foot.append(replayBtn, gotItBtn);
    body.append(
      buildGuideSection("Core loop", CORE_LOOP_ITEMS),
      buildGuideSection("Currencies", CURRENCY_ITEMS),
      buildGuideSection("LGTM vs AI Review vs Eagle Eye & Incidents", MECHANIC_ITEMS),
      buildShortcutsSection(),
      foot,
    );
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
