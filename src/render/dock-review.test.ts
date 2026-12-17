import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorHunk, HunkStatus } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { ratio, seconds, tokens } from "../core/units";
import {
  buildReviewSecondary,
  canAffordAiReview,
  isScannable,
  lgtmSub,
  reviewSpoken,
  reviewSub,
  scanDurationMs,
  scanProgress,
} from "./dock-review";
import { DockScan } from "./dock-scan";

function hunk(status: HunkStatus, id = "h1"): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId: "t",
    templateId: "x",
    filePath: "src/a.ts",
    lines: [{ kind: "add", text: "x", lineNumber: 1 }],
    status,
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

const base = createInitialState(1);

function withSkills(skills: Readonly<Record<string, number>>): GameState {
  return { ...base, upgrades: { ...base.upgrades, skills } };
}

describe("AI Review copy: token cost, duration and catch chance up front", () => {
  it("names the live token cost, scan time and catch % at second 0", () => {
    expect(reviewSub(base)).toBe("-1 ◆ · 1.8s · 60%");
    expect(reviewSpoken(base)).toBe("Costs 1 token, 1.8s scan, 60% catch chance");
    expect(scanDurationMs(base)).toBe(1800);
    expect(lgtmSub(base)).toBe("+$2 · Instant (2×)");
    expect(lgtmSub({ ...base, stats: { ...base.stats, lgtmStreak: 3 } })).toBe(
      "+$2 · Instant (2×+)",
    );
    expect(canAffordAiReview(base)).toBe(true);
  });

  it("shows Free during active Golden Prompt and disables cleanly when out of tokens", () => {
    const golden: GameState = {
      ...base,
      events: {
        ...base.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-1",
          phase: "active",
          remainingSec: seconds(8),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };
    expect(reviewSub(golden)).toBe("Free · 1.8s · 60%");
    expect(reviewSpoken(golden)).toBe("Free, 1.8s scan, 60% catch chance");
    expect(buildReviewSecondary(golden, hunk("pending"), null)?.disabled).toBe(false);

    const broke: GameState = {
      ...base,
      currencies: { ...base.currencies, tokens: tokens(0) },
    };
    expect(canAffordAiReview(broke)).toBe(false);
    expect(reviewSub(broke)).toBe("Need 1 ◆ · tap line free");
    expect(reviewSpoken(broke)).toBe("Need 1 token. Tap a buggy line for free.");
    const disabled = buildReviewSecondary(broke, hunk("pending"), null);
    expect(disabled?.disabled).toBe(true);
    expect(disabled?.sub).toBe("Need 1 ◆ · tap line free");
  });

  it("gets faster with Speed Reading and sharper with Sharp Skim", () => {
    const fast = withSkills({ review_speed: 2 });
    expect(scanDurationMs(fast)).toBeLessThan(1000);
    expect(reviewSub(fast)).toMatch(/^-1 ◆ · 0\.\ds · /);
    expect(reviewSub(withSkills({ skim_accuracy: 3 }))).not.toMatch(/ 60%$/);
  });
});

describe("buildReviewSecondary", () => {
  it("offers AI Review on pending, Scan on a legacy reviewing hunk, nothing without a hunk", () => {
    expect(buildReviewSecondary(base, undefined, null)).toBeNull();
    expect(buildReviewSecondary(base, hunk("pending"), null)?.label).toBe("AI Review");
    expect(buildReviewSecondary(base, hunk("reviewing"), null)?.label).toBe("Scan");
  });

  it("shows Scanning… with progress only for the hunk being scanned", () => {
    const scanning = buildReviewSecondary(base, hunk("pending"), { hunkId: "h1", progress: 0.5 });
    expect(scanning).toMatchObject({
      label: "Scanning…",
      sub: "Reading for bugs · 50%",
      disabled: false,
    });
    expect(scanning?.ariaLabel).toMatch(/Press LGTM to skip/);
    const other = buildReviewSecondary(base, hunk("pending"), { hunkId: "h0", progress: 0.5 });
    expect(other?.progress).toBeNull();
  });
});

describe("scan helpers", () => {
  it("clamps progress to 0..1 and finishes instantly at zero duration", () => {
    expect(scanProgress(100, 1000, 50)).toBe(0);
    expect(scanProgress(100, 1000, 600)).toBe(0.5);
    expect(scanProgress(100, 1000, 5000)).toBe(1);
    expect(scanProgress(100, 0, 100)).toBe(1);
  });

  it("only scans the hunk still under judgement", () => {
    expect(isScannable(hunk("pending"), "h1")).toBe(true);
    expect(isScannable(hunk("reviewing"), "h1")).toBe(true);
    expect(isScannable(hunk("accepted"), "h1")).toBe(false);
    expect(isScannable(hunk("pending", "h2"), "h1")).toBe(false);
    expect(isScannable(undefined, "h1")).toBe(false);
  });
});

describe("DockScan", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports live progress, then completes once after the scan time", () => {
    let now = 0;
    const done: string[] = [];
    const scan = new DockScan(
      (id) => done.push(id),
      () => now,
    );
    scan.start("h1", 1000);
    scan.start("h2", 1000);
    now = 250;
    expect(scan.snapshot()).toEqual({ hunkId: "h1", progress: 0.25 });
    vi.advanceTimersByTime(1000);
    expect(done).toEqual(["h1"]);
    expect(scan.hunkId).toBeNull();
    expect(scan.snapshot()).toBeNull();
  });

  it("cancels cleanly without completing", () => {
    const done: string[] = [];
    const scan = new DockScan((id) => done.push(id));
    scan.start("h1", 500);
    scan.cancel();
    scan.cancel();
    vi.advanceTimersByTime(1000);
    expect(done).toEqual([]);
  });
});
