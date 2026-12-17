import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import { getAct1StoryTickets } from "../progression/tickets";
import { createInitialState } from "../state";
import { step } from "../step";
import { arr, dollars, seconds, xp } from "../units";
import { parseSave, serializeSave } from "./save-codec";
import { validateSquawkState } from "./validate-squawk";
import { validateGameState } from "./validate-state";

const V1_FIXTURE_PATH = resolve(import.meta.dirname, "fixtures/v1-save.json");

describe("career stats recording and save-migration defaults", () => {
  it("records act1ClearSec, act2ClearSec, peakDollarsPerSec, bestMttrSec, and first V1 clear snapshot", () => {
    const base = createInitialState(42);
    // 1. peakDollarsPerSec tracks tick high-water mark even if ARR later drops
    const earning = {
      ...base,
      product: { ...base.product, arr: arr(72_000) },
    };
    const ticked = step(earning, { type: "Tick", dt: seconds(1) });
    expect(ticked.state.stats.peakDollarsPerSec).toBeCloseTo(20);
    const lowered = { ...ticked.state, product: { ...ticked.state.product, arr: arr(3600) } };
    const tickedLow = step(lowered, { type: "Tick", dt: seconds(1) });
    expect(tickedLow.state.stats.peakDollarsPerSec).toBeCloseTo(20);

    // 2. act1ClearSec recorded on AdvanceToAct2
    const readyAct2 = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(1650) },
      currencies: { ...base.currencies, xp: xp(CORE_TUNING.economy.act1PromotionXpRequired) },
      sprint: {
        ...base.sprint,
        shippedTicketIds: getAct1StoryTickets().map((t) => t.id),
      },
    };
    const act2 = step(readyAct2, { type: "AdvanceToAct2" });
    expect(act2.state.clock.act).toBe(2);
    expect(act2.state.stats.act1ClearSec).toBe(1650);

    // 3. act2ClearSec recorded on JobHop 2 -> 3
    const withOffer = {
      ...act2.state,
      clock: { ...act2.state.clock, elapsedSec: seconds(4800) },
      jobHopOffer: {
        fromAct: 2 as const,
        toAct: 3 as const,
        perkChoices: ["perk_seed_funding"],
        offeredAtSec: seconds(4790),
      },
    };
    const act3 = step(withOffer, { type: "JobHop", perkId: "perk_seed_funding" });
    expect(act3.state.clock.act).toBe(3);
    expect(act3.state.stats.act2ClearSec).toBe(4800);

    // 4. bestMttrSec tracks lowest incident MTTR across multiple resolutions
    const incBase = {
      ...act3.state,
      events: {
        ...act3.state.events,
        activeEvent: {
          kind: "incident" as const,
          id: "inc-1",
          bugId: "b-1",
          ticketId: "t-01-blue-button",
          bugType: "stub" as const,
          severity: "minor" as const,
          errorCode: "ERR_STUB",
          startedAtSec: seconds(4810),
          elapsedSec: seconds(18),
          logLines: [],
          matchedCount: 3,
          requiredMatches: 3,
          phase: "choose_resolution" as const,
        },
      },
    };
    const resolved1 = step(incBase, { type: "IncidentChooseResolution", resolution: "rollback" });
    expect(resolved1.state.stats.bestMttrSec).toBe(18);
    const incFaster = {
      ...resolved1.state,
      events: {
        ...resolved1.state.events,
        activeEvent: { ...incBase.events.activeEvent, id: "inc-2", elapsedSec: seconds(9) },
      },
    };
    const resolved2 = step(incFaster, { type: "IncidentChooseResolution", resolution: "rollback" });
    expect(resolved2.state.stats.bestMttrSec).toBe(9);
    const incSlower = {
      ...resolved2.state,
      events: {
        ...resolved2.state.events,
        activeEvent: { ...incBase.events.activeEvent, id: "inc-3", elapsedSec: seconds(25) },
      },
    };
    const resolved3 = step(incSlower, { type: "IncidentChooseResolution", resolution: "rollback" });
    expect(resolved3.state.stats.bestMttrSec).toBe(9);

    // 5. First V1 ending captures immutable snapshot; second ending does not overwrite it
    const atFinale = {
      ...resolved3.state,
      clock: { ...resolved3.state.clock, elapsedSec: seconds(9200) },
      stats: { ...resolved3.state.stats, bugsShipped: 14 },
      boss: {
        bossId: "act3_the_pr",
        act: 3 as const,
        minigameKind: "the_pr_finale" as const,
        startedAtSec: seconds(9190),
        remainingSec: seconds(60),
        durationSec: seconds(60),
        stage: 1,
        totalStages: 3,
        progress: 0,
        target: 1,
        awaitFinaleChoice: true,
      },
    };
    const chaosEnd = step(atFinale, { type: "ChooseFinaleEnding", choice: "lgtm" });
    expect(chaosEnd.state.stats.v1ClearSec).toBe(9200);
    expect(chaosEnd.state.stats.v1Incidents).toBe(3);
    expect(chaosEnd.state.stats.v1BugsShipped).toBe(14);
    expect(chaosEnd.state.stats.v1EndingId).toBe("ending_lgtm_chaos");

    // Replay The PR for True Ending later -> first V1 snapshot remains intact
    const replayFinale = {
      ...chaosEnd.state,
      clock: { ...chaosEnd.state.clock, elapsedSec: seconds(12_000) },
      stats: { ...chaosEnd.state.stats, incidentsSurvived: 9, bugsShipped: 30 },
      boss: { ...atFinale.boss, awaitFinaleChoice: false, target: 1 },
    };
    const trueEnd = step(replayFinale, { type: "TriggerBossAction" });
    expect(trueEnd.state.ending?.chosenEndingId).toBe("ending_review_true");
    expect(trueEnd.state.stats.v1ClearSec).toBe(9200);
    expect(trueEnd.state.stats.v1EndingId).toBe("ending_lgtm_chaos");
  });

  it("loads v1-save.json with clean migration defaults and round-trips populated career & squawk fields", () => {
    const parsed = parseSave(readFileSync(V1_FIXTURE_PATH, "utf8"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { stats, squawk } = parsed.value.state;
    expect(stats.act1ClearSec).toBeNull();
    expect(stats.act2ClearSec).toBeNull();
    expect(stats.v1ClearSec).toBeNull();
    expect(stats.v1Incidents).toBeNull();
    expect(stats.v1BugsShipped).toBeNull();
    expect(stats.v1EndingId).toBeNull();
    expect(stats.peakDollarsPerSec).toBe(0);
    expect(stats.bestMttrSec).toBeNull();
    expect(stats.debugUsed).toBe(false);
    expect(squawk.recentLineIds).toEqual([]);
    expect(squawk.lastAmbientBanterAtSec).toBeNull();
    expect(squawk.lastDmDecisionAtSec).toBeNull();

    const populated = {
      ...parsed.value.state,
      stats: {
        ...stats,
        act1ClearSec: seconds(1700),
        act2ClearSec: seconds(4900),
        v1ClearSec: seconds(9300),
        v1Incidents: 4,
        v1BugsShipped: 11,
        v1EndingId: "ending_review_true" as const,
        peakDollarsPerSec: dollars(245.5),
        bestMttrSec: seconds(10.5),
        debugUsed: true,
      },
      squawk: {
        ...squawk,
        recentLineIds: ["sq-a", "sq-b"],
        lastAmbientBanterAtSec: seconds(120),
        lastDmDecisionAtSec: seconds(210),
      },
    };
    const reparsed = parseSave(serializeSave(populated, parsed.value.savedAt));
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.value.state).toEqual(populated);

    // Rejects invalid career stat and squawk metadata fields cleanly
    const base = createInitialState(1);
    const badPayloads: readonly unknown[] = [
      { ...base, stats: { ...base.stats, act1ClearSec: "bad" } },
      { ...base, stats: { ...base.stats, v1Incidents: "bad" } },
      { ...base, stats: { ...base.stats, v1EndingId: "ending_fake" } },
      { ...base, stats: { ...base.stats, peakDollarsPerSec: "bad" } },
      { ...base, stats: { ...base.stats, bestMttrSec: "bad" } },
      { ...base, stats: { ...base.stats, debugUsed: "yes" } },
    ];
    for (const bad of badPayloads) {
      expect(validateGameState(bad).ok).toBe(false);
    }
    expect(validateSquawkState({ recentLineIds: [123] }, base.squawk).ok).toBe(false);
    expect(validateSquawkState({ lastAmbientBanterAtSec: "bad" }, base.squawk).ok).toBe(false);
    expect(validateSquawkState({ lastDmDecisionAtSec: "bad" }, base.squawk).ok).toBe(false);
  });
});
