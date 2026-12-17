import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import { ACT1_TICKETS } from "../content/tickets";
import { createInitialState } from "../state";
import { step } from "../step";
import { arr, dollars, lessons, ratio, seconds, users, xp } from "../units";
import { getAct1StoryTickets, getTicketDef, makeBugTicketId, makeFillerTicketId } from "./tickets";

describe("progression initialization, authored ticket templates, and jobHop prestige reset", () => {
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

  it("rotates authored filler and bug-ticket templates cleanly and throws on unknown IDs", () => {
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

    expect(() => getTicketDef("unknown-ticket-id")).toThrow("Unknown ticket ID");
    expect(() => getTicketDef("unknown-base#3")).toThrow("Unknown ticket ID");
  });

  it("validates jobHopOffer & perkChoices, resets company state + ticketsShipped, and preserves skills/practices", () => {
    const base = createInitialState(202);
    expect(step(base, { type: "JobHop", perkId: "signing_bonus" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "JobHop",
      reason: "invalid_state",
    });

    const progressed = {
      ...base,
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
            bugType: "null_check" as const,
            severity: "minor" as const,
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
        fromAct: 2 as const,
        toAct: 3 as const,
        perkChoices: ["signing_bonus", "bring_dotfiles", "senior_title"],
        offeredAtSec: seconds(1200),
      },
      stats: { ...base.stats, ticketsShipped: 20 },
    };

    expect(step(progressed, { type: "JobHop", perkId: "   " }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "JobHop",
      reason: "not_found",
    });
    expect(step(progressed, { type: "JobHop", perkId: "invalid_perk" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "JobHop",
      reason: "not_found",
    });

    const hopped = step(progressed, { type: "JobHop", perkId: "signing_bonus" });
    expect(hopped.events).toEqual([
      { type: "JobHopCompleted", hopNumber: 1, perkId: "signing_bonus" },
    ]);
    expect(hopped.state.currencies.dollars).toBe(0);
    expect(hopped.state.currencies.xp).toBe(350);
    expect(hopped.state.currencies.lessons).toBe(14);
    expect(hopped.state.upgrades.tools).toEqual({});
    expect(hopped.state.upgrades.skills).toEqual({ review_speed: 2 });
    expect(hopped.state.upgrades.practices).toEqual({ linter: 1 });
    expect(hopped.state.product.users).toBe(0);
    expect(hopped.state.product.arr).toBe(0);
    expect(hopped.state.prestige.lifetimeArr).toBe(100000);
    expect(hopped.state.prestige.hops).toBe(1);
    expect(hopped.state.prestige.perks).toEqual(["signing_bonus"]);
    expect(hopped.state.stats.ticketsShipped).toBe(0);
    expect(hopped.state.jobHopOffer).toBeNull();
    expect(hopped.state.model.activeModelId).toBe("tab-complete");

    // Picking an already-owned perk on a second hop does not duplicate it in perks[]
    const secondHopState = {
      ...hopped.state,
      jobHopOffer: progressed.jobHopOffer,
    };
    const hoppedAgain = step(secondHopState, { type: "JobHop", perkId: "signing_bonus" });
    expect(hoppedAgain.state.prestige.hops).toBe(2);
    expect(hoppedAgain.state.prestige.perks).toEqual(["signing_bonus"]);
  });
});
