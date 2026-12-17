/**
 * Pointer gestures on the active hunk: drag right fills `--swipe` and accepts at ≥ 1, a quick tap off
 * the buttons starts a review, and a ~1 s still hold skims. Exactly one dispatch per gesture.
 */
import { writeClass, writeStyle } from "./dom";
import {
  HOLD_FEEDBACK_DELAY_MS,
  HOLD_TO_SKIM_MS,
  formatSwipe,
  isPastSlop,
  isRightwardSwipe,
  isTap,
  swipeRatio,
} from "./editor-gesture-math";

/** Callbacks and capabilities for the current hunk state. */
export interface HunkGestureOptions {
  readonly commitDistancePx: number;
  readonly canSwipe: boolean;
  readonly canTap: boolean;
  readonly onAccept: () => void;
  readonly onTap: () => void;
  readonly onHold: () => void;
}

type Phase = "idle" | "pressed" | "dragging" | "done";

interface Press {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly startMs: number;
  readonly isOnButton: boolean;
}

function isOnButton(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("button") !== null;
}

class HunkGestureController {
  private phase: Phase = "idle";
  private press: Press | null = null;
  private ratio = 0;
  private suppressClick = false;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;
  private feedbackTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly surface: HTMLElement,
    private readonly host: HTMLElement,
    private readonly options: HunkGestureOptions,
  ) {}

  readonly onPointerDown = (event: PointerEvent): void => {
    if (!event.isPrimary || event.button !== 0) return;
    if (this.phase === "done") this.setSwipe(0);
    this.suppressClick = false;
    this.press = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startMs: event.timeStamp,
      isOnButton: isOnButton(event.target),
    };
    this.phase = "pressed";
    this.startHoldTimers();
  };

  readonly onPointerMove = (event: PointerEvent): void => {
    const press = this.press;
    if (press?.pointerId !== event.pointerId) return;
    const dx = event.clientX - press.startX;
    const dy = event.clientY - press.startY;
    if (this.phase === "pressed" && isPastSlop(dx, dy)) this.beginMove(event.pointerId, dx, dy);
    if (this.phase === "dragging") this.setSwipe(swipeRatio(dx, this.options.commitDistancePx));
  };

  readonly onPointerUp = (event: PointerEvent): void => {
    const press = this.press;
    if (press?.pointerId !== event.pointerId) return;
    if (this.phase === "dragging") this.releaseDrag(press.pointerId);
    else if (this.isTapRelease(press, event.timeStamp)) this.finish(this.options.onTap);
    this.reset();
  };

  readonly onPointerCancel = (event: PointerEvent): void => {
    const press = this.press;
    if (press?.pointerId !== event.pointerId) return;
    if (this.phase === "dragging") this.springBack(press.pointerId);
    this.reset();
  };

  readonly onClickCapture = (event: MouseEvent): void => {
    if (!this.suppressClick) return;
    this.suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  };

  dispose(): void {
    this.clearHold();
  }

  private startHoldTimers(): void {
    this.feedbackTimer = setTimeout(() => {
      writeClass(this.host, "is-holding", true);
    }, HOLD_FEEDBACK_DELAY_MS);
    this.holdTimer = setTimeout(() => {
      if (this.phase === "pressed") this.finish(this.options.onHold);
    }, HOLD_TO_SKIM_MS);
  }

  private clearHold(): void {
    clearTimeout(this.holdTimer);
    clearTimeout(this.feedbackTimer);
    writeClass(this.host, "is-holding", false);
  }

  private isTapRelease(press: Press, upMs: number): boolean {
    if (this.phase !== "pressed" || !this.options.canTap || press.isOnButton) return false;
    return isTap(upMs - press.startMs);
  }

  private beginMove(pointerId: number, dx: number, dy: number): void {
    this.clearHold();
    if (!this.options.canSwipe || !isRightwardSwipe(dx, dy)) {
      this.phase = "idle";
      return;
    }
    this.phase = "dragging";
    this.surface.setPointerCapture(pointerId);
    writeClass(this.host, "is-dragging", true);
  }

  private endDrag(pointerId: number): void {
    writeClass(this.host, "is-dragging", false);
    if (this.surface.hasPointerCapture(pointerId)) this.surface.releasePointerCapture(pointerId);
  }

  private releaseDrag(pointerId: number): void {
    if (this.ratio >= 1) {
      this.endDrag(pointerId);
      this.finish(this.options.onAccept);
      return;
    }
    this.springBack(pointerId);
  }

  private springBack(pointerId: number): void {
    this.endDrag(pointerId);
    this.suppressClick = true;
    this.phase = "idle";
    this.setSwipe(0);
  }

  private finish(action: () => void): void {
    this.phase = "done";
    this.suppressClick = true;
    this.clearHold();
    action();
  }

  private setSwipe(next: number): void {
    this.ratio = next;
    writeStyle(this.host, "--swipe", formatSwipe(next));
  }

  private reset(): void {
    this.clearHold();
    this.press = null;
    if (this.phase !== "done") this.phase = "idle";
  }
}

/** Attaches gestures to `surface`, writing swipe/hold state onto `host`; returns a detach function. */
export function attachHunkGestures(
  surface: HTMLElement,
  host: HTMLElement,
  options: HunkGestureOptions,
): () => void {
  const controller = new HunkGestureController(surface, host, options);
  surface.addEventListener("pointerdown", controller.onPointerDown);
  surface.addEventListener("pointermove", controller.onPointerMove);
  surface.addEventListener("pointerup", controller.onPointerUp);
  surface.addEventListener("pointercancel", controller.onPointerCancel);
  surface.addEventListener("click", controller.onClickCapture, true);
  return () => {
    controller.dispose();
    surface.removeEventListener("pointerdown", controller.onPointerDown);
    surface.removeEventListener("pointermove", controller.onPointerMove);
    surface.removeEventListener("pointerup", controller.onPointerUp);
    surface.removeEventListener("pointercancel", controller.onPointerCancel);
    surface.removeEventListener("click", controller.onClickCapture, true);
  };
}
