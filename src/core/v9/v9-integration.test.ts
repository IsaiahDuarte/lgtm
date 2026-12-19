import { describe, expect, it } from "vitest";
import { getActBoss } from "../content/act23/bosses-endings";
import { ENDLESS_BOSSES } from "../content/act23/bosses-endless";
import { computeBossTarget, effectiveIncidentMttrSec } from "../formulas-v1";
import { getTicketDef, makeFillerTicketId } from "../progression/tickets";
import {
  selectAct1AutomationView,
  selectAgentOrgView,
  selectEndlessOrgView,
  selectTeachTheBotView,
} from "../selectors/v9-selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { dollars, hunkCount, seconds, users } from "../units";

describe("V9 core integration: pacing, bosses, Endless rotation, and selectors", () => {
  it("triggers scriptedFirstIncident in Act 1 at ticket 12 or on 3+ escaped bugs", () => {
    const base = createInitialState(801);
    const atTicket12: GameState = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(200) },
      tutorial: { ...base.tutorial, introCompleted: true, firstIncidentScripted: false },
      stats: { ...base.stats, ticketsShipped: 12 },
      events: { ...base.events, nextGoldenPromptAtSec: seconds(9999) },
    };
    const res12 = step(atTicket12, { type: "Tick", dt: seconds(1) });
    expect(res12.state.tutorial.firstIncidentScripted).toBe(true);
    expect(res12.state.events.pendingWarning?.kind).toBe("incident");

    const singleMiss: GameState = {
      ...atTicket12,
      stats: { ...base.stats, ticketsShipped: 3, bugsShipped: 1 },
    };
    expect(
      step(singleMiss, { type: "Tick", dt: seconds(1) }).state.tutorial.firstIncidentScripted,
    ).toBe(false);

    const onEscape: GameState = {
      ...atTicket12,
      stats: { ...base.stats, ticketsShipped: 4, bugsShipped: 3 },
    };
    const resEscape = step(onEscape, { type: "Tick", dt: seconds(1) });
    expect(resEscape.state.tutorial.firstIncidentScripted).toBe(true);
    expect(resEscape.state.events.pendingWarning?.kind).toBe("incident");
  });

  it("fills the pre-promotion Act 1 t-20 sprint by auto-triggering Q4 Demo and boosting t-20 on clear", () => {
    const base = createInitialState(802);
    const t20 = getTicketDef("t-20-q4-demo-polish");
    const onT20: GameState = {
      ...base,
      sprint: {
        ...base.sprint,
        activeTicketId: t20.id,
        hunksRequiredForTicket: t20.hunksRequired,
        hunksCommittedInTicket: hunkCount(Math.ceil(t20.hunksRequired * 0.4)),
      },
      events: { ...base.events, nextGoldenPromptAtSec: seconds(9999) },
    };
    const triggered = step(onT20, { type: "Tick", dt: seconds(0.5) });
    expect(triggered.state.boss?.bossId).toBe("act1_quarter_end_demo");

    let curr = triggered.state;
    const target = curr.boss?.target ?? 12;
    for (let i = 0; i < target; i += 1) {
      curr = step(curr, { type: "TriggerBossAction" }).state;
    }
    expect(curr.boss).toBeNull();
    expect(curr.defeatedBossIds).toContain("act1_quarter_end_demo");
    expect(curr.sprint.hunksCommittedInTicket).toBeGreaterThan(onT20.sprint.hunksCommittedInTicket);
  });

  it("scales act1_big_migration target dynamically with model weight and power", () => {
    const migration = getActBoss("act1_big_migration");
    expect(migration).toBeDefined();
    if (migration === undefined) return;

    const weak = createInitialState(803);
    const strong: GameState = {
      ...weak,
      model: {
        ...weak.model,
        activeModelId: "quill-chat",
        unlockedModelIds: ["tab-complete", "quill-chat"],
      },
      upgrades: { ...weak.upgrades, tools: { fast_stream: 8, context_boost: 8 } },
    };
    const weakTarget = computeBossTarget(weak, migration);
    const strongTarget = computeBossTarget(strong, migration);
    expect(strongTarget).toBeGreaterThan(weakTarget);
    expect(strongTarget).toBeGreaterThanOrEqual(8);
  });

  it("rotates dedicated Endless bosses with repeatable rewards and exposes >= 16 unique Endless fillers", () => {
    const uniqueTitles = new Set<string>();
    for (let i = 1; i <= 18; i += 1) {
      uniqueTitles.add(getTicketDef(makeFillerTicketId(i, 3)).title);
    }
    expect(uniqueTitles.size).toBeGreaterThanOrEqual(16);

    const base = createInitialState(804);
    const endlessDue: GameState = {
      ...base,
      clock: { ...base.clock, act: 3, careerLevel: "senior", elapsedSec: seconds(2000) },
      product: { ...base.product, users: users(50000), dollarsPerSec: dollars(400) },
      tutorial: { ...base.tutorial, introCompleted: true, firstIncidentScripted: true },
      events: { ...base.events, nextGoldenPromptAtSec: seconds(9999) },
      defeatedBossIds: ["act3_the_pr"],
      ending: {
        chosenEndingId: "ending_review_true",
        unlockedEndingIds: ["ending_review_true"],
        endlessUnlocked: true,
        endlessActive: true,
        reachedAtSec: seconds(1800),
      },
      stats: { ...base.stats, ticketsShipped: 12 },
    };

    const firstBoss = step(endlessDue, { type: "Tick", dt: seconds(1) });
    expect(firstBoss.state.boss?.bossId).toBe(ENDLESS_BOSSES[0].id);

    let curr = firstBoss.state;
    const target = curr.boss?.target ?? 6;
    for (let i = 0; i < target; i += 1) {
      curr = step(curr, { type: "TriggerBossAction" }).state;
    }
    expect(curr.boss).toBeNull();
    expect(curr.currencies.dollars).toBeGreaterThan(endlessDue.currencies.dollars);

    // Next Endless cadence spawns the 2nd Endless boss, never repeating act3_the_pr
    const nextReady: GameState = {
      ...curr,
      stats: { ...curr.stats, ticketsShipped: curr.v9.endless.nextEndlessBossAtShipCount },
    };
    const secondBoss = step(nextReady, { type: "Tick", dt: seconds(1) });
    expect(secondBoss.state.boss?.bossId).toBe(ENDLESS_BOSSES[1].id);
  });

  it("exposes clean read-only V9 selectors for UI workers across all eras", () => {
    const base = createInitialState(805);
    const act1View = selectAct1AutomationView(base);
    expect(act1View.promptLatchUnlocked).toBe(false);
    expect(act1View.collapsedBoilerplateReview).toBe(true);

    const teachView = selectTeachTheBotView(base);
    expect(teachView.priyaTrust).toBe(25);
    expect(teachView.priyaSkipsBoilerplate).toBe(false);

    const orgView = selectAgentOrgView(base);
    expect(orgView.unlocked).toBe(false);
    expect(orgView.routingUnlocked).toBe(false);

    const endlessView = selectEndlessOrgView(base);
    expect(endlessView.active).toBe(false);
    expect(endlessView.squads).toHaveLength(1);
  });

  it("caps fast_mttr speed multiplier and applies Endless MTTR complexity", () => {
    const base = createInitialState(806);
    const lv2: GameState = { ...base, upgrades: { ...base.upgrades, skills: { fast_mttr: 2 } } };
    expect(effectiveIncidentMttrSec(lv2, seconds(13))).toBeCloseTo(10, 5);

    const lv15Story: GameState = {
      ...base,
      upgrades: { ...base.upgrades, skills: { fast_mttr: 15 } },
    };
    expect(effectiveIncidentMttrSec(lv15Story, seconds(18))).toBeCloseTo(10, 5);

    const lv15Endless: GameState = {
      ...lv15Story,
      ending: {
        chosenEndingId: "ending_review_true",
        unlockedEndingIds: ["ending_review_true"],
        endlessUnlocked: true,
        endlessActive: true,
        reachedAtSec: seconds(3000),
      },
    };
    expect(effectiveIncidentMttrSec(lv15Endless, seconds(18))).toBeCloseTo(16.5, 5);
  });
});
