/**
 * The Clicker Dock's takeover mode: while an event takeover owns the editor, the dock row becomes
 * that event's tactile action buttons (approve tone = the safe / primary call, Space presses it),
 * or one calm status line while the player works inside the takeover. The composition root supplies
 * the takeover through a provider, so render never imports ui. Buttons are rebuilt only when their
 * labels / tones change; each carries `data-action` for tests and runs the latest provider action.
 */
import { button, el, writeAttr, writeHidden, writeText } from "./dom";

export type DockTakeoverTone = "approve" | "neutral" | "danger" | "ours" | "theirs";

export interface DockTakeoverAction {
  readonly id: string;
  readonly label: string;
  readonly sub: string;
  readonly tone: DockTakeoverTone;
  /** `Space`, `Escape`, or a single key (`R`, `H`, `1`) that presses this action. */
  readonly key: string | null;
  readonly disabled: boolean;
  readonly run: () => void;
}

export interface DockTakeover {
  readonly kind: string;
  readonly status: string | null;
  readonly actions: readonly DockTakeoverAction[];
}

/** A UI-supplied calm offer chip (e.g. reopen a dismissed job offer); beats the dock's own offer. */
export interface DockOfferOverride {
  readonly label: string;
  readonly run: () => void;
}

const TONE_CLASS: Readonly<Record<DockTakeoverTone, string>> = {
  approve: "tactile-btn tactile-approve dock-primary dock-tk",
  neutral: "tactile-btn dock-secondary dock-tk",
  danger: "tactile-btn tactile-danger dock-secondary dock-tk",
  ours: "tactile-btn dock-secondary dock-tk dock-tk-ours",
  theirs: "tactile-btn dock-secondary dock-tk dock-tk-theirs",
};

const KEY_HINT: Readonly<Record<string, string>> = { Escape: "Esc" };

function actionButton(spec: DockTakeoverAction, onPress: (id: string) => void): HTMLButtonElement {
  const node = button(TONE_CLASS[spec.tone]);
  node.dataset["action"] = spec.id;
  const text = el("span", "dock-text");
  text.append(el("span", "dock-lbl", spec.label));
  if (spec.sub) text.append(el("span", "dock-sub", spec.sub));
  node.append(text);
  if (spec.key) {
    const kbd = el("kbd", "kbd-hint", KEY_HINT[spec.key] ?? spec.key);
    kbd.setAttribute("aria-hidden", "true");
    node.append(kbd);
    node.setAttribute("aria-keyshortcuts", spec.key);
  }
  node.addEventListener("click", () => {
    onPress(spec.id);
  });
  return node;
}

function signature(takeover: DockTakeover): string {
  return takeover.actions
    .map((spec) => `${spec.id}|${spec.label}|${spec.sub}|${spec.tone}|${spec.key ?? ""}`)
    .join("\n");
}

function matchesKey(spec: DockTakeoverAction, event: KeyboardEvent): boolean {
  if (spec.key === null) return false;
  if (spec.key === "Space") return event.code === "Space";
  if (spec.key === "Escape") return event.key === "Escape";
  return event.key.toLowerCase() === spec.key.toLowerCase();
}

/** The takeover row inside the dock (hidden while no takeover is live). */
export class DockTakeoverRow {
  readonly element = el("div", "dock-takeover");
  private readonly status = el("p", "dock-takeover-status");
  private readonly row = el("div", "dock-takeover-actions");
  private current: DockTakeover | null = null;
  private sig = "";

  constructor() {
    this.element.setAttribute("role", "group");
    this.status.setAttribute("aria-live", "polite");
    this.element.append(this.status, this.row);
    this.element.hidden = true;
  }

  get isActive(): boolean {
    return this.current !== null;
  }

  /** Writes the latest takeover (guarded); returns true when the action buttons were rebuilt. */
  sync(takeover: DockTakeover | null): boolean {
    this.current = takeover;
    writeHidden(this.element, takeover === null);
    if (takeover === null) return false;
    writeAttr(this.element, "data-kind", takeover.kind);
    writeAttr(this.element, "aria-label", `${takeover.kind} actions`);
    writeHidden(this.status, takeover.status === null);
    writeText(this.status, takeover.status ?? "");
    const rebuilt = this.rebuild(takeover);
    takeover.actions.forEach((spec, index) => {
      const node = this.row.children[index];
      if (node) writeAttr(node, "aria-disabled", spec.disabled ? "true" : null);
    });
    return rebuilt;
  }

  /** Presses the action bound to this key; true when the key belonged to the takeover. */
  pressKey(event: KeyboardEvent): boolean {
    const spec = this.current?.actions.find((item) => matchesKey(item, event));
    if (event.code === "Space") event.preventDefault();
    if (!spec) return event.code === "Space";
    event.preventDefault();
    this.press(spec.id);
    return true;
  }

  private rebuild(takeover: DockTakeover): boolean {
    const next = `${takeover.kind}\n${signature(takeover)}`;
    if (next === this.sig) return false;
    this.sig = next;
    this.row.replaceChildren(
      ...takeover.actions.map((spec) =>
        actionButton(spec, (id) => {
          this.press(id);
        }),
      ),
    );
    writeHidden(this.row, takeover.actions.length === 0);
    return true;
  }

  private press(id: string): void {
    const spec = this.current?.actions.find((item) => item.id === id);
    if (spec && !spec.disabled) spec.run();
  }
}
