import { describe, expect, it } from "vitest";
import {
  addArr,
  addDollars,
  addHunkCount,
  addLessons,
  addSeconds,
  addTokensClamped,
  addUsers,
  addXp,
  arr,
  dollars,
  hunkCount,
  lessons,
  ratio,
  seconds,
  tokens,
  users,
  xp,
} from "./units";
import type { Dollars, Tokens } from "./units";

describe("branded units", () => {
  it("constructs every branded unit and supports pure arithmetic helpers", () => {
    expect(addDollars(dollars(10), dollars(2.5))).toBe(12.5);
    expect(addTokensClamped(tokens(15), tokens(10), tokens(20))).toBe(20);
    expect(addTokensClamped(tokens(3), tokens(-10), tokens(20))).toBe(0);
    expect(addXp(xp(5), xp(7))).toBe(12);
    expect(addLessons(lessons(1), lessons(2))).toBe(3);
    expect(addSeconds(seconds(1.5), seconds(0.5))).toBe(2);
    expect(addUsers(users(10), users(-25))).toBe(0);
    expect(addArr(arr(100), arr(-250))).toBe(0);
    expect(addHunkCount(hunkCount(3), hunkCount(-5))).toBe(0);
  });

  it("clamps ratios into [0, 1]", () => {
    expect(ratio(-0.5)).toBe(0);
    expect(ratio(0.42)).toBe(0.42);
    expect(ratio(2.5)).toBe(1);
  });

  it("rejects non-finite values and non-integer hunk counts", () => {
    expect(() => dollars(Number.NaN)).toThrow("Dollars must be finite");
    expect(() => seconds(Number.POSITIVE_INFINITY)).toThrow("Seconds must be finite");
    expect(() => ratio(Number.NaN)).toThrow("Ratio must be finite");
    expect(() => hunkCount(1.5)).toThrow("HunkCount must be an integer");
  });

  it("prevents mixing distinct branded currencies at compile time", () => {
    const budget: Dollars = dollars(100);
    const rateLimit: Tokens = tokens(20);

    // @ts-expect-error Dollars must not be assignable to Tokens
    const wrongTokens: Tokens = budget;
    // @ts-expect-error Raw number must not be assignable to Dollars
    const wrongDollars: Dollars = 50;

    expect(wrongTokens).toBe(100);
    expect(wrongDollars).toBe(50);
    expect(rateLimit).toBe(20);
  });
});
