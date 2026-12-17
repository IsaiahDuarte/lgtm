/**
 * The dock's timed Review scan: `start` arms one scan for a hunk, `snapshot` reports its live 0..1
 * progress each frame, and when the time is up `onDone` fires once (the dock then dispatches
 * `SkimHunk`). `cancel` drops it cleanly (LGTM pressed, hunk gone or changed, view destroyed).
 */
import type { ScanSnapshot } from "./dock-review";
import { scanProgress } from "./dock-review";

interface RunningScan {
  readonly hunkId: string;
  readonly startedAtMs: number;
  readonly durationMs: number;
  readonly timer: ReturnType<typeof setTimeout>;
}

/** Wall clock used for scan progress (injectable for tests). */
export type NowMs = () => number;

const defaultNow: NowMs = () => performance.now();

/** One-at-a-time scan timer owned by the Clicker Dock. */
export class DockScan {
  private running: RunningScan | null = null;

  constructor(
    private readonly onDone: (hunkId: string) => void,
    private readonly now: NowMs = defaultNow,
  ) {}

  /** Hunk being scanned, or null when idle. */
  get hunkId(): string | null {
    return this.running?.hunkId ?? null;
  }

  /** Starts scanning `hunkId` for `durationMs` (a no-op while a scan is already running). */
  start(hunkId: string, durationMs: number): void {
    if (this.running) return;
    const timer = setTimeout(
      () => {
        this.running = null;
        this.onDone(hunkId);
      },
      Math.max(0, durationMs),
    );
    this.running = { hunkId, startedAtMs: this.now(), durationMs, timer };
  }

  /** Drops the running scan without completing it. */
  cancel(): void {
    if (!this.running) return;
    clearTimeout(this.running.timer);
    this.running = null;
  }

  /** Live progress for the dock model, or null when idle. */
  snapshot(): ScanSnapshot | null {
    const scan = this.running;
    if (!scan) return null;
    return {
      hunkId: scan.hunkId,
      progress: scanProgress(scan.startedAtMs, scan.durationMs, this.now()),
    };
  }
}
