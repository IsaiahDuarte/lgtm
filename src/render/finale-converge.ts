/**
 * Finale Convergence (spec §3.4): when the era becomes `finale`, chrome fades, org-map tiles / feed
 * cards fly to the editor centre (`--dx`/`--dy` per tile, measured once), and at 1.5 s one giant
 * `PR #10,482` card fades in; at 2.4 s it clears for the finale takeover. Reduced motion: the
 * static giant card for 1 s, then a direct cut.
 */
import { el, writeAttr, writeStyle } from "./dom";
import { CONVERGE_CARD_AT_MS, CONVERGE_CARD_TEXT, CONVERGE_MS, REDUCED_CARD_MS } from "./era-model";

export type ConvergeFrom = "org" | "foreman";

const FLYER_SELECTORS: Readonly<Record<ConvergeFrom, string>> = {
  org: ".org-map .lane-tile",
  foreman: ".feed .feed-card",
};

export class FinaleConverge {
  private readonly card = el("div", "converge-card num", CONVERGE_CARD_TEXT);
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    private readonly app: HTMLElement,
    private readonly editor: () => HTMLElement | null,
  ) {
    this.card.setAttribute("aria-hidden", "true");
  }

  play(reducedMotion: boolean, from: ConvergeFrom): void {
    this.stop();
    const editor = this.editor();
    if (editor === null) return;
    if (reducedMotion) {
      writeAttr(this.app, "data-converge", "card");
      writeAttr(this.app, "data-converge-from", from);
      editor.append(this.card);
      this.later(REDUCED_CARD_MS, () => {
        this.stop();
      });
      return;
    }
    writeAttr(this.app, "data-converge", "1");
    writeAttr(this.app, "data-converge-from", from);
    this.aimFlyers(editor, from);
    this.later(CONVERGE_CARD_AT_MS, () => {
      editor.append(this.card);
    });
    this.later(CONVERGE_MS, () => {
      this.stop();
    });
  }

  stop(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    writeAttr(this.app, "data-converge", null);
    writeAttr(this.app, "data-converge-from", null);
    this.card.remove();
  }

  /** One layout read per tile, then CSS custom properties only (no per-frame measuring). */
  private aimFlyers(editor: HTMLElement, from: ConvergeFrom): void {
    const box = editor.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    for (const node of editor.querySelectorAll<HTMLElement>(FLYER_SELECTORS[from])) {
      const rect = node.getBoundingClientRect();
      writeStyle(node, "--dx", `${(cx - (rect.left + rect.width / 2)).toFixed(1)}px`);
      writeStyle(node, "--dy", `${(cy - (rect.top + rect.height / 2)).toFixed(1)}px`);
    }
  }

  private later(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }
}
