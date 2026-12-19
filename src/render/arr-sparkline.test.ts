import { describe, expect, it } from "vitest";
import {
  ArrSampler,
  SPARK_SAMPLES,
  ZERO_RATE_LABEL,
  isFlatSeries,
  liveArrRateDisplay,
  sparkAriaLabel,
  sparkPoints,
} from "./arr-sparkline";

describe("ArrSampler", () => {
  it("seeds sample 0 immediately on Era 3 entry and throttles subsequent samples to >= 1s", () => {
    const sampler = new ArrSampler();
    expect(sampler.push(420, 12_000)).toBe(true);
    expect(sampler.values()).toEqual([12_000]);

    expect(sampler.push(420.5, 15_000)).toBe(false);
    expect(sampler.values()).toEqual([12_000]);

    expect(sampler.push(421, 15_000)).toBe(true);
    expect(sampler.values()).toEqual([12_000, 15_000]);
  });

  it("caps buffered samples at SPARK_SAMPLES and clears stale samples on reset or time rewind", () => {
    const sampler = new ArrSampler();
    for (let sec = 0; sec < SPARK_SAMPLES + 10; sec += 1) {
      sampler.push(sec, sec * 100);
    }
    expect(sampler.values()).toHaveLength(SPARK_SAMPLES);

    // Rewinding game clock (save load / reset) clears old samples and immediately seeds sample 0.
    expect(sampler.push(5, 999)).toBe(true);
    expect(sampler.values()).toEqual([999]);

    sampler.reset();
    expect(sampler.values()).toEqual([]);
    expect(sampler.push(5, 500)).toBe(true);
    expect(sampler.values()).toEqual([500]);
  });
});

describe("isFlatSeries and sparkPoints", () => {
  it("flags empty, single-sample, and constant series as flat and draws a full-width baseline", () => {
    expect(isFlatSeries([])).toBe(true);
    expect(isFlatSeries([420_000])).toBe(true);
    expect(isFlatSeries([420_000, 420_000, 420_000])).toBe(true);
    expect(isFlatSeries([420_000, 450_000])).toBe(false);

    expect(sparkPoints([], 100, 20)).toBe("");
    // Single seeded sample must draw a flat baseline across 0..w, never a falling triangle.
    expect(sparkPoints([420_000], 100, 20)).toBe("0.0,19.0 100.0,19.0");
    expect(sparkPoints([100, 100], 100, 20)).toBe("0.0,19.0 100.0,19.0");
  });

  it("renders varying ARR values as a crisp step trend with vertical risers", () => {
    expect(sparkPoints([100, 200], 100, 20)).toBe("0.0,19.0 100.0,19.0 100.0,1.0");
    expect(sparkPoints([100, 200, 200], 100, 20)).toBe("0.0,19.0 50.0,19.0 50.0,1.0 100.0,1.0");
    expect(sparkPoints([100, 100, 200], 100, 20)).toBe("0.0,19.0 50.0,19.0 100.0,19.0 100.0,1.0");
  });
});

describe("liveArrRateDisplay and sparkAriaLabel", () => {
  it("formats positive dollarsPerSec in /min matching the header unit and never emits +$0/s", () => {
    expect(liveArrRateDisplay(3500 / 60)).toEqual({ text: "+$3.50K/min", isZero: false });
    expect(liveArrRateDisplay(5670 / 60)).toEqual({ text: "+$5.67K/min", isZero: false });
    expect(liveArrRateDisplay(1.23e21 / 60)).toEqual({ text: "+$1.23Sx/min", isZero: false });
  });

  it("shows muted 'ship to earn' with isZero=true when dollarsPerSec <= 0 or non-finite", () => {
    expect(liveArrRateDisplay(0)).toEqual({ text: ZERO_RATE_LABEL, isZero: true });
    expect(liveArrRateDisplay(-5)).toEqual({ text: ZERO_RATE_LABEL, isZero: true });
    expect(liveArrRateDisplay(Number.NaN)).toEqual({ text: ZERO_RATE_LABEL, isZero: true });
  });

  it("retains trailing 60s percent growth in the spoken aria-label", () => {
    expect(sparkAriaLabel([100_000, 150_000])).toBe(
      "Annual recurring revenue $150K, up 50 percent in the last minute",
    );
    expect(sparkAriaLabel([200_000, 150_000])).toBe(
      "Annual recurring revenue $150K, down 25 percent in the last minute",
    );
    expect(sparkAriaLabel([420_000])).toBe(
      "Annual recurring revenue $420K, up 0 percent in the last minute",
    );
  });
});
