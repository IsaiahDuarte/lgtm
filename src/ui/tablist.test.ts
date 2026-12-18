import { describe, expect, it } from "vitest";
import { nextTabIndex } from "./tablist";

describe("tablist roving index", () => {
  it("moves horizontally and wraps at both ends", () => {
    expect(nextTabIndex(0, 3, "ArrowRight", "horizontal")).toBe(1);
    expect(nextTabIndex(2, 3, "ArrowRight", "horizontal")).toBe(0);
    expect(nextTabIndex(0, 3, "ArrowLeft", "horizontal")).toBe(2);
    expect(nextTabIndex(1, 3, "ArrowLeft", "horizontal")).toBe(0);
  });

  it("supports Home and End keys", () => {
    expect(nextTabIndex(2, 4, "Home", "horizontal")).toBe(0);
    expect(nextTabIndex(0, 4, "End", "horizontal")).toBe(3);
  });

  it("supports vertical orientation", () => {
    expect(nextTabIndex(0, 3, "ArrowDown", "vertical")).toBe(1);
    expect(nextTabIndex(2, 3, "ArrowDown", "vertical")).toBe(0);
    expect(nextTabIndex(0, 3, "ArrowUp", "vertical")).toBe(2);
    expect(nextTabIndex(1, 3, "ArrowRight", "vertical")).toBeNull();
  });

  it("ignores unrelated keys and empty tablists", () => {
    expect(nextTabIndex(0, 3, "Enter", "horizontal")).toBeNull();
    expect(nextTabIndex(0, 3, "ArrowDown", "horizontal")).toBeNull();
    expect(nextTabIndex(0, 0, "ArrowRight", "horizontal")).toBeNull();
  });
});
