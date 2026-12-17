import { describe, expect, it } from "vitest";
import { JOB_HOP_PERKS } from "../content/act23/bosses-endings";
import { getStoryTicketsForAct } from "../content/catalog";
import { CORE_TUNING } from "../content/events";
import { ACT1_TICKETS } from "../content/tickets";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { arr, dollars, lessons, ratio, seconds, users, xp } from "../units";
import { checkActProgression, countStoryTicketsShippedInAct } from "./acts";
import { getAct1StoryTickets, getTicketDef, makeBugTicketId, makeFillerTicketId } from "./tickets";

function makeAct2ProgressedState(): GameState {
  const base = createInitialState(202);
  return {
    ...base,
    clock: { ...base.clock, act: 2, careerLevel: "mid" },
    currencies: {
      ...base.currencies,
      dollars: dollars(999),
      xp: xp(350),
      lessons: lessons(14),
    },
    product: { users: users(800), arr: arr(42000), dollarsPerSec: dollars(12) },
    prestige: { lifetimeArr: arr(100000), hops: 0, perks: [] },
    model: {
      activeModelId: "quill-chat",
      availableModelIds: ["tab-complete", "quill-chat"],
      unlockedModelIds: ["tab-complete", "quill-chat"],
    },
    prod: {
      latentBugs: [
        {
          id: "b1",
          bugType: "null_check",
          severity: "minor",
          ticketId: ACT1_TICKETS[0].id,
          introducedAtSec: seconds(5),
        },
      ],
      rolledBack: [],
      coverageDebt: ratio(0.15),
    },
    upgrades: {
      tools: { plus_plan: 3, auto_commit: 1 },
      skills: { review_speed: 2 },
      practices: { linter: 1 },
      toggles: { yoloMode: true, fridayDeploys: false },
    },
    jobHopOffer: {
      fromAct: 2,
      toAct: 3,
      perkChoices: JOB_HOP_PERKS.map((perk) => perk.id),
      offeredAtSec: seconds(1200),
    },
    stats: { ...base.stats, ticketsShipped: 20, careerTicketsShipped: 40 },
  };
}

describe("progression initialization, Acts 1-3 story beats, and jobHop perks", () => {
  it("initializes Act 1 with only non-filler story tickets and CORE_TUNING tokens", () => {
    const initial = createInitialState(101);
    const storyTickets = getAct1StoryTickets();
    expect(storyTickets.every((t) => !t.isFiller)).toBe(true);
    expect(initial.sprint.activeTicketId).toBe(storyTickets[0]?.id);
    expect(initial.sprint.backlogOrder).toEqual(storyTickets.map((t) => t.id));
    expect(initial.sprint.backlogOrder).toHaveLength(20);
    expect(initial.currencies.tokenCap).toBe(CORE_TUNING.tokens.initialCap);
    expect(initial.currencies.tokenRefillPerSec).toBe(CORE_TUNING.tokens.initialRefillPerSec);
  });

  it("rotates authored filler and bug-ticket templates cleanly across acts and throws on unknown IDs", () => {
    const authored = getTicketDef(ACT1_TICKETS[0].id);
    expect(authored.id).toBe(ACT1_TICKETS[0].id);

    const filler1 = getTicketDef(makeFillerTicketId(1));
    const filler2 = getTicketDef(makeFillerTicketId(2));
    expect(filler1.isFiller).toBe(true);
    expect(filler1.isBugTicket).toBeUndefined();
    expect(filler1.id).toMatch(/^t-filler-.*#1$/);
    expect(filler2.id).toMatch(/^t-filler-.*#2$/);
    expect(filler1.title).not.toBe(filler2.title);

    const bug1 = getTicketDef(makeBugTicketId(1));
    const bug2 = getTicketDef(makeBugTicketId(2));
    expect(bug1.isBugTicket).toBe(true);
    expect(bug1.id).toMatch(/^t-bug-.*#1$/);
    expect(bug2.id).toMatch(/^t-bug-.*#2$/);
    expect(bug1.title).not.toBe(bug2.title);

    expect(getTicketDef(makeFillerTicketId(1, 2)).act).toBe(2);
    expect(getTicketDef(makeBugTicketId(1, 3)).act).toBe(3);
    expect(() => getTicketDef("unknown-ticket-id")).toThrow("Unknown ticket ID");
    expect(() => getTicketDef("unknown-base#3")).toThrow("Unknown ticket ID");
  });

  it("promotes Act 1 -> Act 2 via AdvanceToAct2 once 20 story tickets and promotion XP are met", () => {
    const initial = createInitialState(55);
    expect(step(initial, { type: "AdvanceToAct2" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "AdvanceToAct2",
      reason: "locked",
    });

    const act1Ids = getStoryTicketsForAct(1).map((t) => t.id);
    const ready: GameState = {
      ...initial,
      currencies: { ...initial.currencies, xp: CORE_TUNING.economy.act1PromotionXpRequired },
      sprint: { ...initial.sprint, shippedTicketIds: act1Ids },
      stats: { ...initial.stats, ticketsShipped: 20, careerTicketsShipped: 20 },
    };

    const promoted = step(ready, { type: "AdvanceToAct2" });
    expect(promoted.state.clock.act).toBe(2);
    expect(promoted.state.clock.careerLevel).toBe("mid");
    expect(promoted.state.sprint.activeTicketId).toBe(getStoryTicketsForAct(2)[0]?.id);
    expect(promoted.state.sprint.backlogOrder).toHaveLength(20);
    expect(promoted.events.some((e) => e.type === "ActAdvanced" && e.to === 2)).toBe(true);
    expect(promoted.state.story.firedBeatIds).toContain("act2_ai_first");

    // Calling AdvanceToAct2 again once already in Act 2 rejects cleanly
    expect(step(promoted.state, { type: "AdvanceToAct2" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "AdvanceToAct2",
      reason: "invalid_state",
    });
  });

  it("triggers Act 2 layoffs with roster effects at ticket #10 and job-hop offer on Act 2 completion", () => {
    const base = createInitialState(88);
    const act2Ids = getStoryTicketsForAct(2).map((t) => t.id);
    const midAct2: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      sprint: {
        ...base.sprint,
        backlogOrder: act2Ids,
        backlogIndex: 9,
        shippedTicketIds: act2Ids.slice(0, 10),
      },
    };
    expect(countStoryTicketsShippedInAct(midAct2, 2)).toBe(10);

    const afterLayoffs = checkActProgression(midAct2);
    expect(afterLayoffs.state.story.layoffsOccurred).toBe(true);
    expect(afterLayoffs.state.squawk.roster["standup-bot"]).toBe("laid_off");
    expect(afterLayoffs.events.some((e) => e.type === "LayoffsTriggered")).toBe(true);
    // Remaining backlog doubled from 10 to 20 and inserted right after current ticket (index 10..19)
    expect(afterLayoffs.state.sprint.backlogOrder).toHaveLength(30);
    expect(afterLayoffs.state.sprint.backlogOrder[10]).toContain("#");
    expect(afterLayoffs.state.sprint.backlogOrder[20]).toBe(act2Ids[10]);

    const endAct2: GameState = {
      ...afterLayoffs.state,
      sprint: { ...afterLayoffs.state.sprint, shippedTicketIds: act2Ids },
    };
    const offered = checkActProgression(endAct2);
    expect(offered.state.squawk.roster.priya).toBe("ooo");
    expect(offered.state.jobHopOffer?.fromAct).toBe(2);
    expect(offered.state.jobHopOffer?.toAct).toBe(3);
    expect(offered.state.jobHopOffer?.perkChoices).toEqual([
      "signing_bonus",
      "bring_your_dotfiles",
      "senior_title",
    ]);
    expect(offered.state.story.firedBeatIds).toContain("act2_priya_quits");
    expect(offered.state.story.firedBeatIds).toContain("act2_job_hop_offer");
  });

  it("executes Act 2 -> Act 3 JobHop with all 3 perks, promotes to Senior @ Sprout, and preserves skills/practices", () => {
    const base = createInitialState(202);
    expect(step(base, { type: "JobHop", perkId: "signing_bonus" }).events[0]?.type).toBe(
      "CommandRejected",
    );

    const progressed = makeAct2ProgressedState();
    expect(step(progressed, { type: "JobHop", perkId: "   " }).events[0]?.type).toBe(
      "CommandRejected",
    );
    expect(step(progressed, { type: "JobHop", perkId: "invalid_perk" }).events[0]?.type).toBe(
      "CommandRejected",
    );

    // Perk 1: signing_bonus -> $500 starting budget
    const bonusHop = step(progressed, { type: "JobHop", perkId: "signing_bonus" });
    expect(bonusHop.events.some((e) => e.type === "JobHopCompleted" && e.hopNumber === 1)).toBe(
      true,
    );
    expect(
      bonusHop.events.some(
        (e) => e.type === "ActAdvanced" && e.from === 2 && e.to === 3 && e.careerLevel === "senior",
      ),
    ).toBe(true);
    expect(bonusHop.state.clock.act).toBe(3);
    expect(bonusHop.state.clock.careerLevel).toBe("senior");
    expect(bonusHop.state.currencies.dollars).toBe(500);
    expect(bonusHop.state.currencies.xp).toBe(350);
    expect(bonusHop.state.currencies.lessons).toBe(14);
    expect(bonusHop.state.upgrades.tools).toEqual({});
    expect(bonusHop.state.upgrades.skills).toEqual({ review_speed: 2 });
    expect(bonusHop.state.upgrades.practices).toEqual({ linter: 1 });
    expect(bonusHop.state.product.users).toBe(0);
    expect(bonusHop.state.product.arr).toBe(0);
    expect(bonusHop.state.prestige.lifetimeArr).toBe(100000);
    expect(bonusHop.state.prestige.hops).toBe(1);
    expect(bonusHop.state.prestige.perks).toEqual(["signing_bonus"]);
    expect(bonusHop.state.stats.ticketsShipped).toBe(0);
    expect(bonusHop.state.sprint.activeTicketId).toBe(getStoryTicketsForAct(3)[0]?.id);
    expect(bonusHop.state.story.firedBeatIds).toContain("act3_welcome");
    expect(bonusHop.state.squawk.roster.priya).toBe("online");
    expect(bonusHop.state.jobHopOffer).toBeNull();

    // Perk 2: bring_your_dotfiles -> Auto-commit level 1
    const dotfilesHop = step(progressed, { type: "JobHop", perkId: "bring_your_dotfiles" });
    expect(dotfilesHop.state.upgrades.tools["auto_commit"]).toBe(1);
    expect(dotfilesHop.state.currencies.dollars).toBe(0);

    // Perk 3: senior_title -> Quill Agent unlocked and active
    const seniorHop = step(progressed, { type: "JobHop", perkId: "senior_title" });
    expect(seniorHop.state.model.activeModelId).toBe("quill-agent");
    expect(seniorHop.state.model.unlockedModelIds).toContain("quill-agent");
    expect(seniorHop.state.upgrades.tools["quill_agent"]).toBe(1);

    // Picking an already-owned perk on a second hop does not duplicate it in perks[]
    const secondHopState: GameState = {
      ...bonusHop.state,
      jobHopOffer: {
        fromAct: 2,
        toAct: 2,
        perkChoices: ["signing_bonus"],
        offeredAtSec: seconds(0),
      },
    };
    const hoppedAgain = step(secondHopState, { type: "JobHop", perkId: "signing_bonus" });
    expect(hoppedAgain.state.clock.careerLevel).toBe("mid");
    expect(hoppedAgain.state.prestige.hops).toBe(2);
    expect(hoppedAgain.state.prestige.perks).toEqual(["signing_bonus"]);
    const hopAct1 = step(
      {
        ...bonusHop.state,
        jobHopOffer: {
          fromAct: 1,
          toAct: 1,
          perkChoices: ["signing_bonus"],
          offeredAtSec: seconds(0),
        },
      },
      { type: "JobHop", perkId: "signing_bonus" },
    );
    expect(hopAct1.state.clock.careerLevel).toBe("junior");
  });

  it("auto-promotes Act 1 -> Act 2 when XP crosses threshold via review after ticket #20, and fires Act 3 Theo beat", () => {
    const initial = createInitialState(59);
    const act1Ids = getStoryTicketsForAct(1).map((t) => t.id);
    const almostPromoted: GameState = {
      ...initial,
      currencies: {
        ...initial.currencies,
        xp: xp(CORE_TUNING.economy.act1PromotionXpRequired - 1),
      },
      sprint: { ...initial.sprint, shippedTicketIds: act1Ids },
      editor: {
        ...initial.editor,
        hunks: [
          {
            id: "h-review-promo",
            laneIndex: 0,
            ticketId: act1Ids[19] ?? "t-20-q4-demo-polish",
            templateId: "ht-1",
            filePath: "src/demo.ts",
            lines: [{ lineNumber: 1, kind: "add", text: "export const ok = true;" }],
            status: "reviewing",
            streamProgress: ratio(1),
            bug: null,
            reviewedByPlayer: false,
            createdAtSec: seconds(100),
          },
        ],
      },
    };

    const reviewed = step(almostPromoted, { type: "ReviewMarkClean", hunkId: "h-review-promo" });
    expect(reviewed.state.clock.act).toBe(2);
    expect(reviewed.state.clock.careerLevel).toBe("mid");
    expect(reviewed.events.some((e) => e.type === "ActAdvanced" && e.to === 2)).toBe(true);

    // Act 3 Theo vibe-coding beat fires at 5 Act 3 story tickets shipped
    const act3Ids = getStoryTicketsForAct(3).map((t) => t.id);
    const act3Mid: GameState = {
      ...initial,
      clock: { ...initial.clock, act: 3, careerLevel: "senior" },
      sprint: { ...initial.sprint, shippedTicketIds: act3Ids.slice(0, 5) },
    };
    const afterTheo = checkActProgression(act3Mid);
    expect(afterTheo.state.story.firedBeatIds).toContain("act3_theo_main");
  });
});
