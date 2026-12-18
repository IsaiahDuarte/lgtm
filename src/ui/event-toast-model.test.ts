import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import { dollars, xp } from "../core/units";
import { TOAST_ICONS, enqueueToasts, toastsForEvents } from "./event-toast-model";

describe("event-toast-model", () => {
  it("turns milestones and act advances into toast items", () => {
    const state = createInitialState(1);
    const items = toastsForEvents(
      [
        { type: "MilestoneAchieved", milestoneId: "m_first_commit", rewardDollars: dollars(25) },
        { type: "ActAdvanced", from: 1, to: 2, careerLevel: "mid" },
        { type: "FlowStateEnded" },
      ],
      state,
    );
    expect(items).toHaveLength(2);
    expect(items[0]?.kind).toBe("milestone");
    expect(items[0]?.reward).toBe("+$25");
    expect(items[1]?.kind).toBe("perf_review");
    expect(items[1]?.title).toContain("Mid-level Engineer");
  });

  it("deduplicates and caps queued toasts", () => {
    const base = [{ id: "a", kind: "milestone" as const, title: "A", body: "", reward: null }];
    const next = enqueueToasts(
      base,
      [
        { id: "a", kind: "milestone", title: "A", body: "", reward: null },
        { id: "b", kind: "milestone", title: "B", body: "", reward: null },
        { id: "c", kind: "milestone", title: "C", body: "", reward: null },
      ],
      2,
    );
    expect(next.map((item) => item.id)).toEqual(["b", "c"]);
  });
});

describe("Acts 2-3 toasts", () => {
  it("toasts unlocked achievements with their title and description", () => {
    const state = createInitialState(1);
    const items = toastsForEvents(
      [
        { type: "AchievementUnlocked", achievementId: "button_is_blue" },
        { type: "LayoffsTriggered" },
      ],
      state,
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe("achievement");
    expect(items[0]?.title).toBe("Achievement · Blue Button Energy");
    expect(items[0]?.body).toMatch(/first ticket/);
    expect(TOAST_ICONS.achievement).toBe("trophy");
    expect(TOAST_ICONS.milestone).not.toBe("star");
  });

  it("toasts timed challenge outcomes with unmistakable ok / warn tones", () => {
    const state = createInitialState(1);
    const items = toastsForEvents(
      [
        {
          type: "ChallengeCompleted",
          challengeId: "chal-1",
          kind: "eod_demo",
          title: "CEO Demo Sprint",
          rewardDollars: dollars(40),
          rewardXp: xp(15),
        },
        {
          type: "ChallengeFailed",
          challengeId: "chal-2",
          kind: "review_sprint",
          title: "Priya's Audit",
        },
      ],
      state,
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      kind: "challenge_ok",
      title: "Goal met! CEO Demo Sprint · +$40 · +15 XP",
    });
    expect(items[1]).toMatchObject({
      kind: "challenge_fail",
      title: "Missed goal: Priya's Audit",
    });
  });
});
