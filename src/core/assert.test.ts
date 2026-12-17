import { describe, expect, it } from "vitest";
import { assertNever, err, invariant, ok } from "./assert";
import type { Result } from "./assert";

describe("assert helpers", () => {
  it("constructs ok and err Result values", () => {
    const success: Result<number, string> = ok(42);
    const failure: Result<number, string> = err("bad input");

    expect(success).toEqual({ ok: true, value: 42 });
    expect(failure).toEqual({ ok: false, error: "bad input" });
  });

  it("passes invariant when condition is true and throws when false", () => {
    expect(() => {
      invariant(true, "should not throw");
    }).not.toThrow();

    expect(() => {
      invariant(false, "broken contract");
    }).toThrow("Invariant failed: broken contract");
  });

  it("throws a descriptive error when assertNever is reached at runtime", () => {
    const unexpected: unknown = { type: "Bogus" };
    expect(() => {
      Reflect.apply(assertNever, undefined, [unexpected]);
    }).toThrow('Unexpected exhaustive value: {"type":"Bogus"}');
  });
});
