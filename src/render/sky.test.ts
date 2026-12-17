import { describe, expect, it } from "vitest";
import { hourOfDay, skyPhaseForDayTime, skyPhaseForHour } from "./sky";

const DAY_SEC = 360;
const SEC_PER_HOUR = DAY_SEC / 24;

describe("hourOfDay", () => {
  it("starts the run at 9am", () => {
    expect(hourOfDay(0)).toBe(9);
  });

  it("maps one in-game day onto 24 hours and wraps", () => {
    expect(hourOfDay(SEC_PER_HOUR * 3)).toBeCloseTo(12);
    expect(hourOfDay(SEC_PER_HOUR * 15)).toBeCloseTo(0);
    expect(hourOfDay(DAY_SEC)).toBeCloseTo(9);
  });
});

describe("skyPhaseForHour", () => {
  it.each([
    [6, "day"],
    [12, "day"],
    [17.9, "day"],
    [18, "dusk"],
    [19.5, "dusk"],
    [20, "night"],
    [2, "night"],
    [5, "dusk"],
    [5.9, "dusk"],
  ] as const)("hour %f is %s", (hour, phase) => {
    expect(skyPhaseForHour(hour)).toBe(phase);
  });
});

describe("skyPhaseForDayTime", () => {
  it("is day at the start of the run and night 13 hours later", () => {
    expect(skyPhaseForDayTime(0)).toBe("day");
    expect(skyPhaseForDayTime(SEC_PER_HOUR * 9.5)).toBe("dusk");
    expect(skyPhaseForDayTime(SEC_PER_HOUR * 13)).toBe("night");
  });
});
