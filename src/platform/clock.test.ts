import { describe, expect, it } from "vitest";
import { createBrowserClock, createFakeClock } from "./clock";

describe("platform clock adapters", () => {
  it("advances wall and perf clocks and flushes scheduled frames deterministically", () => {
    const clock = createFakeClock(1_000_000, 50);
    const seen: number[] = [];

    const cancelledHandle = clock.requestFrame((ts) => {
      seen.push(-ts);
    });
    clock.requestFrame((ts) => {
      seen.push(ts);
      clock.requestFrame((nextTs) => {
        seen.push(nextTs);
      });
    });
    clock.cancelFrame(cancelledHandle);

    expect(clock.pendingFrameCount()).toBe(1);
    expect(clock.stepFrame(16)).toBe(1);
    expect(seen).toEqual([66]);
    expect(clock.nowMs()).toBe(1_000_016);
    expect(clock.perfNowMs()).toBe(66);
    expect(clock.pendingFrameCount()).toBe(1);

    expect(clock.stepFrame(20)).toBe(1);
    expect(seen).toEqual([66, 86]);
    expect(clock.pendingFrameCount()).toBe(0);

    clock.setNowMs(2_000_000);
    expect(clock.nowMs()).toBe(2_000_000);
    expect(clock.perfNowMs()).toBe(86);
  });

  it("rejects negative or non-finite time advances on FakeClock", () => {
    const clock = createFakeClock();
    expect(() => {
      clock.advance(-5);
    }).toThrow(/deltaMs/);
    expect(() => {
      clock.advance(Number.NaN);
    }).toThrow(/deltaMs/);
    expect(() => {
      clock.setNowMs(Number.POSITIVE_INFINITY);
    }).toThrow(/epochMs/);
  });

  it("provides a browser clock that safely schedules and cancels frames in Node fallback mode", () => {
    const clock = createBrowserClock();
    expect(clock.nowMs()).toBeGreaterThan(0);
    expect(clock.perfNowMs()).toBeGreaterThanOrEqual(0);

    let called = false;
    const handle = clock.requestFrame(() => {
      called = true;
    });
    clock.cancelFrame(handle);
    expect(called).toBe(false);
  });
});
