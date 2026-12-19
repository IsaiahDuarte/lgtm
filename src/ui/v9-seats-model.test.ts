import { describe, expect, it } from "vitest";
import { selectAgentOrgView } from "../core/selectors/v9-selectors";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { isSpriteIconId } from "./icon-ids";
import {
  ALL_SEAT_ROLES,
  ERA2_SEAT_ROLES,
  formatSeatSheetTitle,
  formatSeatTokenShare,
  SEAT_ROLE_ICONS,
  SEAT_ROLE_SHORT_LABELS,
  seatTierQuirkText,
} from "./v9-seats-model";

function makeOrgState(act: 2 | 3): GameState {
  const base = createInitialState(19);
  return {
    ...base,
    clock: { ...base.clock, act, careerLevel: act === 3 ? "senior" : "mid" },
    model: {
      ...base.model,
      availableModelIds: ["tab-complete", "quill-chat", "quill-agent", "quill-3-reasoning"],
      unlockedModelIds: ["tab-complete", "quill-chat", "quill-agent", "quill-3-reasoning"],
    },
  };
}

describe("v9-seats-model", () => {
  it("maps every role to a valid sprite glyph and concise phone short label", () => {
    expect(ALL_SEAT_ROLES).toEqual(["coder", "reviewer", "fixer", "planner", "release"]);
    expect(ERA2_SEAT_ROLES).toEqual(["coder", "reviewer"]);
    for (const role of ALL_SEAT_ROLES) {
      expect(isSpriteIconId(SEAT_ROLE_ICONS[role]), role).toBe(true);
      expect(SEAT_ROLE_SHORT_LABELS[role].length).toBeLessThanOrEqual(4);
    }
    expect(SEAT_ROLE_ICONS).toEqual({
      coder: "terminal",
      reviewer: "eye",
      fixer: "wrench",
      planner: "layers",
      release: "rocket",
    });
  });

  it("formats Era 2 seat titles by role and Era 3 seat titles by 1-based lane number", () => {
    const era2 = selectAgentOrgView(makeOrgState(2));
    expect(formatSeatSheetTitle("seat-coder-1", era2)).toBe("Coder seat");
    expect(formatSeatSheetTitle("seat-reviewer-1", era2)).toBe("Reviewer seat");

    const era3 = selectAgentOrgView(makeOrgState(3));
    expect(formatSeatSheetTitle("seat-coder-1", era3)).toBe("Lane 1 seat");
    expect(formatSeatSheetTitle("seat-reviewer-1", era3)).toBe("Lane 2 seat");
    expect(formatSeatTokenShare(0.125)).toBe("13% of tokens per seat");
    expect(formatSeatTokenShare(0.5)).toBe("50% of tokens per seat");
  });

  it("describes role-specific tier quirks including live reviewer catch rate", () => {
    const org = selectAgentOrgView(makeOrgState(3));
    const reviewerFast = seatTierQuirkText("reviewer", "fast", org);
    expect(reviewerFast).toContain(`${String(org.reviewerCatchRatesPct.fast)}% catch`);
    expect(reviewerFast).toContain("sycophant");

    expect(seatTierQuirkText("coder", "heavy", org)).toContain("% speed");
    expect(seatTierQuirkText("fixer", "heavy", org)).toContain("Handles critical");
    expect(seatTierQuirkText("fixer", "fast", org)).toContain("Routine incidents");
    expect(seatTierQuirkText("planner", "flagship", org)).toContain("4 parallel lanes");
    expect(seatTierQuirkText("release", "heavy", org)).toContain("safe rollback");
  });
});
