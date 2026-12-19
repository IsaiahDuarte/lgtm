import { describe, expect, it } from "vitest";
import { getEndlessOkr } from "../core/content/v9/endless-okrs";
import type { PostmortemDraftState, QuarterlyOkrState } from "../core/state";
import { seconds } from "../core/units";
import {
  computeOkrProgressRatio,
  formatOkrMutatorEffect,
  formatOkrRemaining,
} from "./v9-okr-modal";
import { postmortemCategoryMeta, resolveDraftPerks } from "./v9-postmortem-modal";

describe("v9-postmortem-modal helpers", () => {
  it("maps core perk categories to spec pill tags (Process / Tooling / Culture)", () => {
    expect(postmortemCategoryMeta("playbook_mod")).toEqual({ attr: "process", label: "Process" });
    expect(postmortemCategoryMeta("lint_rule")).toEqual({ attr: "tooling", label: "Tooling" });
    expect(postmortemCategoryMeta("seat_perk")).toEqual({ attr: "culture", label: "Culture" });
  });

  it("resolves known perk IDs in option order and skips unknown IDs safely", () => {
    const draft: PostmortemDraftState = {
      id: "pm-1",
      incidentId: "inc-1",
      options: ["pm_auto_lint_rule", "unknown_id", "pm_two_key_fasttrack", "pm_reviewer_bootcamp"],
      createdAtSec: seconds(420),
    };
    const perks = resolveDraftPerks(draft);
    expect(perks.map((p) => p.id)).toEqual([
      "pm_auto_lint_rule",
      "pm_two_key_fasttrack",
      "pm_reviewer_bootcamp",
    ]);
  });
});

describe("v9-okr-modal helpers", () => {
  it("formats remaining OKR duration cleanly", () => {
    expect(formatOkrRemaining(0)).toBe("0s");
    expect(formatOkrRemaining(45)).toBe("45s");
    expect(formatOkrRemaining(125)).toBe("2m 05s");
  });

  it("formats mutator modifiers and recommended playbook on one line", () => {
    const tokenDiet = getEndlessOkr("okr_token_diet");
    expect(formatOkrMutatorEffect(tokenDiet)).toBe("Tokens -28% · Reward +40% · Rec: Ship It");
    const zeroSev = getEndlessOkr("okr_zero_sev1");
    expect(formatOkrMutatorEffect(zeroSev)).toBe("Reward +35% · Rec: Gatekeeper");
    expect(formatOkrMutatorEffect(undefined)).toBe("Active quarter mutator");
  });

  it("computes clamped 0..1 progress ratios for count-based and zero-incident OKRs", () => {
    const baseOkr: QuarterlyOkrState = {
      quarterIndex: 3,
      okrId: "okr_ship_frenzy",
      title: "Ship Frenzy",
      mutatorId: "okr_ship_frenzy",
      remainingSec: seconds(90),
      durationSec: seconds(180),
      progress: 6,
      target: 12,
      streak: 1,
      completedQuarters: 2,
      failedIncidentsInQuarter: 0,
    };
    expect(computeOkrProgressRatio(baseOkr, getEndlessOkr("okr_ship_frenzy"))).toBe(0.5);

    const zeroSevOk: QuarterlyOkrState = {
      ...baseOkr,
      okrId: "okr_zero_sev1",
      target: 0,
      failedIncidentsInQuarter: 0,
    };
    expect(computeOkrProgressRatio(zeroSevOk, getEndlessOkr("okr_zero_sev1"))).toBe(1);
    expect(
      computeOkrProgressRatio(
        { ...zeroSevOk, failedIncidentsInQuarter: 1 },
        getEndlessOkr("okr_zero_sev1"),
      ),
    ).toBe(0);
  });
});
