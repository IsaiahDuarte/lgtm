/**
 * Era morph player (spec §3.2.1 / §3.3.3): stamps `data-morph` + `data-morph-beat` on `.app` on the
 * promotion beat schedule, drops a `PROMOTED` stamp, and packs clones of the visible hunk rows into
 * `.morph-ghosts` (the real list is untouched; CSS animates `transform` only). Skippable at any
 * time; never blocks input. Reduced motion: the stamp shows statically, no beats.
 */
import { el, writeAttr, writeStyle } from "./dom";
import { PROMOTE_MS, PROMOTE_STEPS, REDUCED_STAMP_MS, REORG_MS } from "./era-model";
import type { MorphBeat } from "./era-model";

const MAX_GHOSTS = 6;
const FALLBACK_GHOSTS: readonly string[] = [
  "src/workspace/sprint.ts",
  "src/agents/foreman-feed.ts",
  "src/pipeline/ci-runner.ts",
];
/** Transient PROMOTED stamp clears promptly so it never lingers over playfield data. */
const STAMP_FADE_MS = 1150;

export type MorphKind = "promote" | "reorg";

export class EraMorph {
  private readonly stamp = el("div", "morph-stamp", "PROMOTED");
  private readonly ghosts = el("div", "morph-ghosts");
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private playing = false;

  constructor(
    private readonly app: HTMLElement,
    private readonly editor: () => HTMLElement | null,
  ) {
    this.stamp.setAttribute("aria-hidden", "true");
    this.ghosts.setAttribute("aria-hidden", "true");
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  play(kind: MorphKind, reducedMotion: boolean): void {
    this.skip();
    if (kind === "reorg") {
      if (reducedMotion) return;
      this.start("reorg");
      this.later(REORG_MS, () => {
        this.skip();
      });
      return;
    }
    this.editor()?.append(this.stamp);
    if (reducedMotion) {
      this.later(REDUCED_STAMP_MS, () => {
        this.stamp.remove();
      });
      return;
    }
    this.start("1");
    this.packGhosts();
    this.later(STAMP_FADE_MS, () => {
      this.stamp.remove();
    });
    for (const step of PROMOTE_STEPS) {
      this.later(step.atMs, () => {
        this.beat(step.beat, step.phase);
      });
    }
    this.later(PROMOTE_MS, () => {
      this.skip();
    });
  }

  /** Jumps to the end state: attributes off, stamp and ghosts gone, timers cleared. */
  skip(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.playing = false;
    writeAttr(this.app, "data-morph", null);
    writeAttr(this.app, "data-morph-beat", null);
    this.stamp.remove();
    this.ghosts.replaceChildren();
    this.ghosts.remove();
  }

  destroy(): void {
    this.skip();
  }

  private start(phase: string): void {
    this.playing = true;
    writeAttr(this.app, "data-morph", phase);
  }

  private beat(beat: MorphBeat, phase: string): void {
    writeAttr(this.app, "data-morph", phase);
    writeAttr(this.app, "data-morph-beat", beat);
    if (beat === "collapse") this.packGhosts();
  }

  /** Clones visible hunk rows (or dim workspace placeholders) into `.morph-ghosts` so the editor never flashes black. */
  private packGhosts(): void {
    const editor = this.editor();
    if (editor === null) return;
    const rows = Array.from(editor.querySelectorAll(".hunks > li:not([hidden])")).slice(
      -MAX_GHOSTS,
    );
    const labels =
      rows.length > 0
        ? rows.map((row) => row.querySelector(".file")?.textContent ?? "")
        : FALLBACK_GHOSTS;
    const clones = labels.map((label, index) => {
      const ghost = el("div", "morph-ghost", label);
      writeStyle(ghost, "--i", String(index));
      return ghost;
    });
    this.ghosts.replaceChildren(...clones);
    editor.append(this.ghosts);
  }

  private later(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }
}
