import { describe, expect, it } from "vitest";
import { ACT_BOSSES, getActBoss } from "../content/act23/bosses-endings";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, dollars, ratio, seconds, users } from "../units";
import { computeBossTarget, startBoss } from "./bosses";

describe("Act bosses, measured-power scaling, The PR finale endings, and Endless mode", () => {
  it("computes boss targets from measured sustained power while ignoring manual Flow/Golden bursts", () => {
    const base = createInitialState(10);
    const measured: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      product: {
        ...base.product,
        users: users(5000),
        arr: arr(500000),
        dollarsPerSec: dollars(100),
      },
      stats: {
        ...base.stats,
        activeTimeSec: seconds(600),
        hunksReviewed: 120,
        sustainedHunksPerSec: 2.5,
      },
      upgrades: {
        ...base.upgrades,
        tools: { cloud_autoscale: 4, more_servers: 4 },
        skills: { fast_mttr: 3 },
      },
    };
    const withBursts: GameState = {
      ...measured,
      flow: { meter: ratio(0), activeRemainingSec: seconds(10), durationSec: seconds(12) },
      events: {
        ...measured.events,
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-1",
          phase: "active",
          remainingSec: seconds(8),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };

    for (const boss of ACT_BOSSES) {
      const targetA = computeBossTarget(measured, boss);
      const targetB = computeBossTarget(withBursts, boss);
      expect(targetA).toBe(targetB);
      expect(targetA).toBeGreaterThanOrEqual(boss.powerScaling.minTarget);
      expect(targetA).toBeLessThanOrEqual(boss.powerScaling.maxTarget);
    }
  });

  it("auto-starts Act 2 The Audit on trigger ticket, advances via TriggerBossAction, and pays victory rewards", () => {
    const base = createInitialState(21);
    const atAudit: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      product: {
        ...base.product,
        users: users(2000),
        arr: arr(180000),
        dollarsPerSec: dollars(50),
      },
      sprint: { ...base.sprint, activeTicketId: "t2-10-the-audit" },
    };

    const started = step(atAudit, { type: "Tick", dt: seconds(0.5) });
    expect(started.state.boss?.bossId).toBe("act2_the_audit");
    expect(
      started.events.some((e) => e.type === "BossStarted" && e.bossId === "act2_the_audit"),
    ).toBe(true);
    expect(started.state.story.firedBeatIds).toContain("act2_boss_audit");

    let current = started.state;
    const target = current.boss?.target ?? 5;
    let victoryEventFound = false;
    for (let i = 0; i < target; i += 1) {
      const res = step(current, { type: "TriggerBossAction" });
      current = res.state;
      if (
        res.events.some(
          (e) =>
            e.type === "BossCompleted" &&
            e.bossId === "act2_the_audit" &&
            e.victory &&
            e.collectibleId === "sticker_soc2_compliant_ish",
        )
      ) {
        victoryEventFound = true;
      }
    }

    expect(victoryEventFound).toBe(true);
    expect(current.boss).toBeNull();
    expect(current.defeatedBossIds).toContain("act2_the_audit");
    expect(current.currencies.dollars).toBeGreaterThan(0);
    expect(current.currencies.xp).toBeGreaterThanOrEqual(220);
    expect(current.currencies.lessons).toBeGreaterThanOrEqual(5);
  });

  it("retries failed mid-act bosses after cooldown and never softlocks failed Act 3 Review finale", () => {
    const base = createInitialState(22);
    const bossDef = getActBoss("act2_3am_sev1");
    expect(bossDef).toBeDefined();
    if (bossDef === undefined) return;

    const atSev1: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      sprint: { ...base.sprint, activeTicketId: "t2-19-the-3am-sev1" },
    };
    const started = step(atSev1, { type: "Tick", dt: seconds(1) });
    expect(started.state.boss?.bossId).toBe("act2_3am_sev1");

    const expired = step(started.state, { type: "Tick", dt: seconds(bossDef.durationSec + 5) });
    expect(expired.state.boss).toBeNull();
    expect(expired.state.bossRetryCooldownSec).toBeGreaterThan(0);
    expect(expired.state.defeatedBossIds).not.toContain("act2_3am_sev1");
    expect(
      expired.events.some(
        (e) => e.type === "BossCompleted" && e.bossId === "act2_3am_sev1" && !e.victory,
      ),
    ).toBe(true);

    // Does not restart before cooldown elapses, then automatically retries once cooldown finishes
    const midCool = step(expired.state, { type: "Tick", dt: seconds(10) });
    expect(midCool.state.boss).toBeNull();
    const retried = step(midCool.state, { type: "Tick", dt: seconds(25) });
    expect(retried.state.boss?.bossId).toBe("act2_3am_sev1");

    let curr = retried.state;
    const target = curr.boss?.target ?? 3;
    for (let i = 0; i < target; i += 1) {
      curr = step(curr, { type: "TriggerBossAction" }).state;
    }
    expect(curr.boss).toBeNull();
    expect(curr.defeatedBossIds).toContain("act2_3am_sev1");

    // Failed Act 3 Review finale timer re-arms awaitFinaleChoice (zero softlock!)
    const atFinale: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      sprint: { ...base.sprint, activeTicketId: "t3-20-the-pr" },
    };
    const opened = step(atFinale, { type: "Tick", dt: seconds(1) });
    const reviewing = step(opened.state, { type: "ChooseFinaleEnding", choice: "review" });
    expect(reviewing.state.boss?.awaitFinaleChoice).toBe(false);
    const timedOut = step(reviewing.state, { type: "Tick", dt: seconds(90) });
    expect(timedOut.state.boss?.bossId).toBe("act3_the_pr");
    expect(timedOut.state.boss?.awaitFinaleChoice).toBe(true);
    expect(timedOut.state.boss?.progress).toBe(0);
    expect(timedOut.state.ending).toBeNull();

    // Player can retry Review or pick LGTM cleanly after timing out
    const lgtmAfterFail = step(timedOut.state, { type: "ChooseFinaleEnding", choice: "lgtm" });
    expect(lgtmAfterFail.state.ending?.chosenEndingId).toBe("ending_lgtm_chaos");
  });

  it("enforces one-minigame-at-a-time between bosses, events/warnings, and Act 1 StartBoss", () => {
    const base = createInitialState(29);
    const auditWithOverdueEvents: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid", elapsedSec: seconds(800) },
      product: { ...base.product, users: users(5000), arr: arr(200000) },
      events: { ...base.events, nextGoldenPromptAtSec: seconds(100) },
      prod: {
        ...base.prod,
        latentBugs: [
          {
            id: "bug-1",
            bugType: "null_check",
            severity: "critical",
            ticketId: "t2-10-the-audit",
            introducedAtSec: seconds(10),
          },
        ],
      },
      sprint: { ...base.sprint, activeTicketId: "t2-10-the-audit" },
    };
    const auditDef = getActBoss("act2_the_audit");
    expect(auditDef).toBeDefined();
    if (auditDef === undefined) return;
    const started = startBoss(auditWithOverdueEvents, auditDef);
    const ticked = step(started.state, { type: "Tick", dt: seconds(5) });
    expect(ticked.state.events.activeEvent).toBeNull();
    expect(ticked.state.events.pendingWarning).toBeNull();
    expect(ticked.events.some((e) => e.type === "EventWarningIssued")).toBe(false);

    // Boss will not start while a warning or active event is present
    const blockedByWarning: GameState = {
      ...auditWithOverdueEvents,
      events: {
        ...auditWithOverdueEvents.events,
        pendingWarning: { kind: "golden_prompt", message: "Incoming", remainingSec: seconds(2) },
      },
    };
    expect(step(blockedByWarning, { type: "Tick", dt: seconds(0.5) }).state.boss).toBeNull();

    // StartBoss handles Act 1 bosses and rejects invalid/locked/active states
    expect(step(base, { type: "StartBoss", bossId: "nope" }).events[0]?.type).toBe(
      "CommandRejected",
    );
    expect(step(base, { type: "StartBoss", bossId: "act1_big_migration" }).events[0]?.type).toBe(
      "CommandRejected",
    );
    const act1Ready: GameState = {
      ...base,
      sprint: { ...base.sprint, activeTicketId: "t-14-sso-login" },
    };
    const act1Boss = step(act1Ready, { type: "StartBoss", bossId: "act1_big_migration" });
    expect(act1Boss.state.boss?.bossId).toBe("act1_big_migration");
    expect(
      step(act1Boss.state, { type: "StartBoss", bossId: "act1_big_migration" }).events[0]?.type,
    ).toBe("CommandRejected");
  });

  it("handles Act 3 The PR (10,482 files changed) both endings, Priya V2 hook DM, and Endless mode", () => {
    const base = createInitialState(33);
    const act3Finale: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior" },
      product: {
        ...base.product,
        users: users(40000),
        arr: arr(1200000),
        dollarsPerSec: dollars(300),
      },
      sprint: { ...base.sprint, activeTicketId: "t3-20-the-pr" },
    };

    // Cannot enter Endless before an ending or choose finale before The PR opens
    expect(step(act3Finale, { type: "EnterEndlessMode" }).events[0]?.type).toBe("CommandRejected");
    expect(step(act3Finale, { type: "ChooseFinaleEnding", choice: "lgtm" }).events[0]?.type).toBe(
      "CommandRejected",
    );
    expect(step(act3Finale, { type: "TriggerBossAction" }).events[0]?.type).toBe("CommandRejected");

    const opened = step(act3Finale, { type: "Tick", dt: seconds(1) });
    expect(opened.state.boss?.bossId).toBe("act3_the_pr");
    expect(opened.state.boss?.awaitFinaleChoice).toBe(true);
    expect(opened.state.stats.thePrOpened).toBe(true);
    expect(opened.state.achievements).toContain("ten_thousand_files");

    // Timer pauses while waiting for finale choice; TriggerBossAction rejected until choice made
    const pausedTick = step(opened.state, { type: "Tick", dt: seconds(30) });
    expect(pausedTick.state.boss?.remainingSec).toBe(opened.state.boss?.remainingSec);
    expect(step(opened.state, { type: "TriggerBossAction" }).events[0]?.type).toBe(
      "CommandRejected",
    );

    // Branch A: Choose "lgtm" -> Chaos Ending + 6-line epilogue + Priya V2 hook + Endless unlock
    const chaos = step(opened.state, { type: "ChooseFinaleEnding", choice: "lgtm" });
    expect(
      chaos.events.some((e) => e.type === "EndingReached" && e.endingId === "ending_lgtm_chaos"),
    ).toBe(true);
    expect(chaos.state.boss).toBeNull();
    expect(chaos.state.ending?.chosenEndingId).toBe("ending_lgtm_chaos");
    expect(chaos.state.ending?.endlessUnlocked).toBe(true);
    expect(chaos.state.story.firedBeatIds).toContain("ending_lgtm_chaos");
    expect(chaos.state.story.firedBeatIds).toContain("v2_hook");
    expect(chaos.state.achievements).toContain("chaos_ending");

    const endless = step(chaos.state, { type: "EnterEndlessMode" });
    expect(endless.state.ending?.endlessActive).toBe(true);
    // Idempotent second call
    expect(step(endless.state, { type: "EnterEndlessMode" }).events).toEqual([]);

    // Branch B: Choose "review" -> Eagle-Eye Review Gauntlet -> True Ending
    const reviewStart = step(opened.state, { type: "ChooseFinaleEnding", choice: "review" });
    expect(reviewStart.state.boss?.awaitFinaleChoice).toBe(false);

    let curr = reviewStart.state;
    const gauntletTarget = curr.boss?.target ?? 8;
    let reachedTrueEnding = false;
    for (let i = 0; i < gauntletTarget; i += 1) {
      const res = step(curr, { type: "TriggerBossAction" });
      curr = res.state;
      if (
        res.events.some((e) => e.type === "EndingReached" && e.endingId === "ending_review_true")
      ) {
        reachedTrueEnding = true;
      }
    }
    expect(reachedTrueEnding).toBe(true);
    expect(curr.boss).toBeNull();
    expect(curr.ending?.chosenEndingId).toBe("ending_review_true");
    expect(curr.story.firedBeatIds).toContain("ending_review_true");
    expect(curr.story.firedBeatIds).toContain("v2_hook");
    expect(curr.achievements).toContain("true_ending");
  });
});
