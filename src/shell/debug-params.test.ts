import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEBUG_PARAMS,
  MAX_SPEED_MULTIPLIER,
  MIN_SPEED_MULTIPLIER,
  parseDebugParams,
} from "./debug-params";

describe("parseDebugParams", () => {
  it("always returns safe defaults in production builds regardless of query flags", () => {
    const validQuery = parseDebugParams("?debug=1&speed=50&act=3&seed=42", false);
    expect(validQuery).toEqual({ ok: true, value: DEFAULT_DEBUG_PARAMS });

    const invalidQuery = parseDebugParams("?debug=bogus&speed=NaN&act=99&seed=abc", false);
    expect(invalidQuery).toEqual({ ok: true, value: DEFAULT_DEBUG_PARAMS });
  });

  it("returns defaults when query string is empty in dev mode", () => {
    const result = parseDebugParams("", true);
    expect(result).toEqual({ ok: true, value: DEFAULT_DEBUG_PARAMS });
  });

  it("parses valid debug, speed, act, and seed params in dev mode", () => {
    const result = parseDebugParams("?debug=1&speed=2.5&act=2&seed=1337", true);
    expect(result).toEqual({
      ok: true,
      value: {
        debugOverlay: true,
        speedMultiplier: 2.5,
        startAct: 2,
        seed: 1337,
      },
    });
  });

  it("accepts boolean debug forms and all valid acts and negative integer seeds", () => {
    expect(parseDebugParams("?debug=true&act=1&seed=-7", true)).toEqual({
      ok: true,
      value: { debugOverlay: true, speedMultiplier: 1, startAct: 1, seed: -7 },
    });
    expect(parseDebugParams("?debug=0&act=3&seed=0", true)).toEqual({
      ok: true,
      value: { debugOverlay: false, speedMultiplier: 1, startAct: 3, seed: 0 },
    });
  });

  it("clamps positive finite speed multipliers to [0.1, 100]", () => {
    const tooSlow = parseDebugParams("?speed=0.001", true);
    expect(tooSlow).toEqual({
      ok: true,
      value: { ...DEFAULT_DEBUG_PARAMS, speedMultiplier: MIN_SPEED_MULTIPLIER },
    });

    const tooFast = parseDebugParams("?speed=9999", true);
    expect(tooFast).toEqual({
      ok: true,
      value: { ...DEFAULT_DEBUG_PARAMS, speedMultiplier: MAX_SPEED_MULTIPLIER },
    });
  });

  it("returns typed errors for invalid debug, speed, act, or seed values without throwing", () => {
    const badDebug = parseDebugParams("?debug=yes", true);
    expect(badDebug.ok).toBe(false);
    if (!badDebug.ok) expect(badDebug.error.param).toBe("debug");

    for (const rawSpeed of ["", "0", "-4", "abc", "Infinity", "NaN"]) {
      const badSpeed = parseDebugParams(`?speed=${rawSpeed}`, true);
      expect(badSpeed.ok).toBe(false);
      if (!badSpeed.ok) expect(badSpeed.error.param).toBe("speed");
    }

    for (const rawAct of ["", "0", "4", "1.5", "two"]) {
      const badAct = parseDebugParams(`?act=${rawAct}`, true);
      expect(badAct.ok).toBe(false);
      if (!badAct.ok) expect(badAct.error.param).toBe("act");
    }

    for (const rawSeed of ["", "1.5", "abc", "Infinity", "99999999999999999999999"]) {
      const badSeed = parseDebugParams(`?seed=${rawSeed}`, true);
      expect(badSeed.ok).toBe(false);
      if (!badSeed.ok) expect(badSeed.error.param).toBe("seed");
    }
  });
});
