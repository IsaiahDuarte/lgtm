import { describe, expect, it } from "vitest";
import { previewFeatures, quantizeLevel } from "./desk-model";

describe("previewFeatures", () => {
  it("starts as a bare grey CRUD page", () => {
    const features = previewFeatures(0);
    expect(features.version).toBe("v0.0");
    expect(features.hasCta).toBe(false);
    expect(features.navItems).toBe(0);
    expect(features.rows).toBe(1);
    expect(features.ariaLabel).toBe("Product preview: Claims Portal v0.0, 0 features shipped");
  });

  it("grows the blue button first, then nav and rows", () => {
    const first = previewFeatures(1);
    expect(first.hasCta).toBe(true);
    expect(first.ariaLabel).toBe("Product preview: Claims Portal v0.1, 1 feature shipped");
    const later = previewFeatures(4);
    expect(later.navItems).toBe(3);
    expect(later.rows).toBe(3);
    expect(later.version).toBe("v0.4");
  });

  it("caps nav items and rows", () => {
    const features = previewFeatures(40);
    expect(features.navItems).toBe(3);
    expect(features.rows).toBe(4);
  });

  it("never grows from negative or fractional counts", () => {
    expect(previewFeatures(-2).shippedCount).toBe(0);
    expect(previewFeatures(2.7).shippedCount).toBe(2);
  });
});

describe("quantizeLevel", () => {
  it("clamps and snaps to 20 steps", () => {
    expect(quantizeLevel(0.512)).toBe(0.5);
    expect(quantizeLevel(1.4)).toBe(1);
    expect(quantizeLevel(-1)).toBe(0);
    expect(quantizeLevel(Number.NaN)).toBe(0);
    expect(quantizeLevel(0.26, 4)).toBe(0.25);
  });
});
