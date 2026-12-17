import { describe, expect, it } from "vitest";
import { getAvailableBossIds } from "../selectors/selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, dollars, seconds, users } from "../units";

describe("Boss availability, Act 1 Marcus Squawk warnings, and replaying The PR for both endings", () => {
  it("allows earning both chaos_ending and true_ending in a single save via StartBoss without auto-spawning", () => {
    const base = createInitialState(701);
    const atFinale: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      product: {
        ...base.product,
        users: users(40000),
        arr: arr(1200000),
        dollarsPerSec: dollars(300),
      },
      events: { ...base.events, nextGoldenPromptAtSec: seconds(500) },
      sprint: { ...base.sprint, activeTicketId: "t3-20-the-pr" },
    };

    const opened = step(atFinale, { type: "Tick", dt: seconds(1) });
    expect(opened.state.boss?.bossId).toBe("act3_the_pr");

    const chaos = step(opened.state, { type: "ChooseFinaleEnding", choice: "lgtm" });
    expect(chaos.state.achievements).toContain("chaos_ending");
    expect(chaos.state.achievements).not.toContain("true_ending");
    expect(chaos.state.defeatedBossIds).toContain("act3_the_pr");

    const endless = step(chaos.state, { type: "EnterEndlessMode" });
    expect(endless.state.ending?.endlessActive).toBe(true);

    // Must not auto-spawn after first ending, even across 200s of ticks
    const ticked = step(endless.state, { type: "Tick", dt: seconds(200) });
    expect(ticked.state.boss).toBeNull();
    expect(getAvailableBossIds(ticked.state)).toContain("act3_the_pr");

    // Explicit StartBoss re-opens The PR at awaitFinaleChoice while second ending is locked
    const reopened = step(ticked.state, { type: "StartBoss", bossId: "act3_the_pr" });
    expect(reopened.state.boss?.bossId).toBe("act3_the_pr");
    expect(reopened.state.boss?.awaitFinaleChoice).toBe(true);

    // Repeating an already-unlocked ending backs out cleanly with zero rewards/events (no farming!)
    const repeatLgtm = step(reopened.state, { type: "ChooseFinaleEnding", choice: "lgtm" });
    expect(repeatLgtm.state.boss).toBeNull();
    expect(repeatLgtm.events).toEqual([]);
    expect(repeatLgtm.state.currencies.dollars).toBe(reopened.state.currencies.dollars);
    expect(repeatLgtm.state.currencies.xp).toBe(reopened.state.currencies.xp);
    expect(repeatLgtm.state.currencies.lessons).toBe(reopened.state.currencies.lessons);
    expect(repeatLgtm.state.ending?.chosenEndingId).toBe("ending_lgtm_chaos");

    // Re-open again and earn the second (Review) ending
    const reopenedForReview = step(repeatLgtm.state, { type: "StartBoss", bossId: "act3_the_pr" });
    let curr = step(reopenedForReview.state, {
      type: "ChooseFinaleEnding",
      choice: "review",
    }).state;
    const target = curr.boss?.target ?? 8;
    for (let i = 0; i < target; i += 1) {
      curr = step(curr, { type: "TriggerBossAction" }).state;
    }

    expect(curr.boss).toBeNull();
    expect(curr.ending?.unlockedEndingIds).toEqual(["ending_lgtm_chaos", "ending_review_true"]);
    expect(curr.ending?.endlessActive).toBe(true);
    expect(curr.achievements).toContain("chaos_ending");
    expect(curr.achievements).toContain("true_ending");
    expect(getAvailableBossIds(curr)).not.toContain("act3_the_pr");

    // Once both endings are unlocked, StartBoss rejects cleanly
    expect(step(curr, { type: "StartBoss", bossId: "act3_the_pr" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "StartBoss",
      reason: "invalid_state",
    });
  });

  it("announces Act 1 boss Squawk warning and keeps earlier-act undefeated bosses startable after promotion & Job Hop", () => {
    const base = createInitialState(702);
    expect(getAvailableBossIds(base)).toEqual([]);

    // Reaching Act 1 mid-boss trigger ticket emits Marcus's @here warning once without breaking Act 1 flow
    const atMigration: GameState = {
      ...base,
      sprint: { ...base.sprint, activeTicketId: "t-14-sso-login" },
    };
    const warned = step(atMigration, { type: "Tick", dt: seconds(1) });
    expect(warned.state.boss).toBeNull();
    expect(warned.state.story.firedBeatIds).toContain("act1_boss_big_migration");
    expect(warned.events.some((e) => e.type === "SquawkMessagePosted")).toBe(true);
    expect(getAvailableBossIds(warned.state)).toContain("act1_big_migration");

    // Second tick does not duplicate the warning
    const secondTick = step(warned.state, { type: "Tick", dt: seconds(1) });
    expect(secondTick.events.some((e) => e.type === "SquawkMessagePosted")).toBe(false);

    // Even after promoting to Act 2 or Job Hopping to Act 3, undefeated earlier-act bosses stay startable
    const inAct3: GameState = {
      ...warned.state,
      clock: { ...warned.state.clock, act: 3, careerLevel: "senior" },
      sprint: {
        ...warned.state.sprint,
        activeTicketId: "t3-01-landing-page",
        shippedTicketIds: [],
      },
    };
    const availableInAct3 = getAvailableBossIds(inAct3);
    expect(availableInAct3).toContain("act1_big_migration");
    expect(availableInAct3).toContain("act1_quarter_end_demo");
    expect(availableInAct3).toContain("act2_the_audit");
    expect(availableInAct3).toContain("act2_3am_sev1");
    expect(availableInAct3).not.toContain("act3_the_pr");

    const startedEarlier = step(inAct3, { type: "StartBoss", bossId: "act1_big_migration" });
    expect(startedEarlier.state.boss?.bossId).toBe("act1_big_migration");

    // Future-act boss in Act 1 remains locked
    expect(step(base, { type: "StartBoss", bossId: "act2_the_audit" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "StartBoss",
      reason: "locked",
    });
  });
});
