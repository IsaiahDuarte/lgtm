/**
 * V9 §3 Batch Skim hold gesture on `.queue-pill`:
 *  - `< 250ms` release: normal tap (opens Review Queue).
 *  - `250..1199ms` release: cancel, reset `--skim-p: 0`, no action.
 *  - `>= 1200ms` hold: dispatch `BatchSkimBoilerplate`, hold `data-skim="done"` for 600ms.
 * Driven via `requestAnimationFrame` + `setPointerCapture`; zero CSS transitions on fill.
 */
import { srOnly, writeAttr, writeStyle } from "./dom";

export const SKIM_TAP_MAX_MS = 250;
export const SKIM_HOLD_MS = 1200;
export const SKIM_DONE_MS = 600;

export type SkimReleaseOutcome = "tap" | "cancel" | "complete";

/** Pure threshold classifier for pointer release duration on `.queue-pill`. */
export function classifySkimRelease(elapsedMs: number): SkimReleaseOutcome {
  if (elapsedMs < SKIM_TAP_MAX_MS) return "tap";
  if (elapsedMs >= SKIM_HOLD_MS) return "complete";
  return "cancel";
}

/** Normalized `0..1` fill progress for `--skim-p` across the 1200ms hold window. */
export function skimProgress01(elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  return Math.min(1, elapsedMs / SKIM_HOLD_MS);
}

export interface BatchSkimHoldOptions {
  readonly onTap: () => void;
  readonly onSkim: () => void;
  readonly isUnlocked: () => boolean;
}

export interface BatchSkimHoldController {
  sync(unlocked: boolean): void;
  destroy(): void;
}

type SkimPhase = "idle" | "holding" | "done";

let hintSeq = 0;

function tryCapture(node: HTMLElement, pointerId: number): void {
  if (typeof node.setPointerCapture !== "function") return;
  try {
    node.setPointerCapture(pointerId);
  } catch {
    // Pointer may already be released in synthetic test environments.
  }
}

function tryRelease(node: HTMLElement, pointerId: number): void {
  if (typeof node.releasePointerCapture !== "function") return;
  try {
    node.releasePointerCapture(pointerId);
  } catch {
    // Ignore when pointer capture was not active.
  }
}

class BatchSkimHold implements BatchSkimHoldController {
  private readonly hint: HTMLSpanElement;
  private phase: SkimPhase = "idle";
  private pointerId: number | null = null;
  private startMs = 0;
  private rafId: number | null = null;
  private doneTimer: ReturnType<typeof setTimeout> | undefined;
  private suppressClick = false;

  constructor(
    private readonly pill: HTMLButtonElement,
    private readonly options: BatchSkimHoldOptions,
  ) {
    hintSeq += 1;
    this.hint = srOnly("Hold to skim all");
    this.hint.id = `queue-skim-hint-${String(hintSeq)}`;
    this.pill.append(this.hint);
    this.pill.addEventListener("pointerdown", this.onPointerDown);
    this.pill.addEventListener("pointerup", this.onPointerUp);
    this.pill.addEventListener("pointercancel", this.onPointerCancel);
    this.pill.addEventListener("click", this.onClick);
  }

  sync(unlocked: boolean): void {
    if (!unlocked) {
      this.abortHold();
      clearTimeout(this.doneTimer);
      this.phase = "idle";
      writeStyle(this.pill, "--skim-p", "0");
      writeAttr(this.pill, "data-skim", null);
      writeAttr(this.pill, "aria-describedby", null);
      writeAttr(this.pill, "aria-keyshortcuts", null);
      return;
    }
    writeAttr(this.pill, "aria-describedby", this.hint.id);
    writeAttr(this.pill, "aria-keyshortcuts", "Shift+Q");
    if (this.phase === "idle") writeAttr(this.pill, "data-skim", "ready");
  }

  destroy(): void {
    this.abortHold();
    clearTimeout(this.doneTimer);
    this.pill.removeEventListener("pointerdown", this.onPointerDown);
    this.pill.removeEventListener("pointerup", this.onPointerUp);
    this.pill.removeEventListener("pointercancel", this.onPointerCancel);
    this.pill.removeEventListener("click", this.onClick);
    this.hint.remove();
  }

  private abortHold(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    if (this.pointerId !== null) tryRelease(this.pill, this.pointerId);
    this.pointerId = null;
    if (this.phase === "holding") {
      this.phase = "idle";
      writeStyle(this.pill, "--skim-p", "0");
      writeAttr(this.pill, "data-skim", this.options.isUnlocked() ? "ready" : null);
    }
  }

  private finishSkim(): void {
    this.abortHold();
    this.phase = "done";
    this.suppressClick = true;
    writeStyle(this.pill, "--skim-p", "1");
    writeAttr(this.pill, "data-skim", "done");
    this.options.onSkim();
    clearTimeout(this.doneTimer);
    this.doneTimer = setTimeout(() => {
      this.phase = "idle";
      writeStyle(this.pill, "--skim-p", "0");
      writeAttr(this.pill, "data-skim", this.options.isUnlocked() ? "ready" : null);
    }, SKIM_DONE_MS);
  }

  private readonly tick = (): void => {
    if (this.phase !== "holding") return;
    const elapsed = performance.now() - this.startMs;
    if (elapsed >= SKIM_HOLD_MS) {
      this.finishSkim();
      return;
    }
    writeStyle(this.pill, "--skim-p", skimProgress01(elapsed).toFixed(3));
    this.rafId = requestAnimationFrame(this.tick);
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !this.options.isUnlocked() || this.phase !== "idle") return;
    this.phase = "holding";
    this.pointerId = event.pointerId;
    this.startMs = performance.now();
    this.suppressClick = false;
    tryCapture(this.pill, event.pointerId);
    writeAttr(this.pill, "data-skim", "holding");
    writeStyle(this.pill, "--skim-p", "0");
    this.rafId = requestAnimationFrame(this.tick);
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.phase !== "holding" || event.pointerId !== this.pointerId) return;
    const outcome = classifySkimRelease(performance.now() - this.startMs);
    if (outcome === "complete") {
      this.finishSkim();
      return;
    }
    this.abortHold();
    if (outcome === "cancel") this.suppressClick = true;
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    if (this.phase !== "holding" || event.pointerId !== this.pointerId) return;
    this.abortHold();
    this.suppressClick = true;
  };

  private readonly onClick = (event: MouseEvent): void => {
    if (this.suppressClick) {
      this.suppressClick = false;
      event.preventDefault();
      return;
    }
    this.options.onTap();
  };
}

/** Attaches the V9 §3 press-and-hold Batch Skim gesture to `.queue-pill`. */
export function attachBatchSkimHold(
  pill: HTMLButtonElement,
  options: BatchSkimHoldOptions,
): BatchSkimHoldController {
  return new BatchSkimHold(pill, options);
}
