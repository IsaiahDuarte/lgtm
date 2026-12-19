import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { step } from "../core/step";
import { arr, dollars, seconds, users } from "../core/units";
import { createDevActState } from "./dev-act";
import { computeOfflineCatchUp, MAX_OFFLINE_CATCHUP_SEC, MIN_OFFLINE_CATCHUP_SEC } from "./offline";

function withOnCallBot(state: GameState): GameState {
  return {
    ...state,
    upgrades: { ...state.upgrades, practices: { ...state.upgrades.practices, oncall_bot: 1 } },
  };
}

function withPreexistingIncident(base: GameState): GameState {
  const ticketId = base.sprint.backlogOrder[0] ?? "t-01-blue-button";
  return {
    ...base,
    events: {
      ...base.events,
      activeEvent: {
        kind: "incident",
        id: "inc_preexisting",
        bugId: "bug_preexisting",
        ticketId,
        bugType: "stub",
        severity: "major",
        errorCode: "ERR_NOT_IMPLEMENTED",
        startedAtSec: seconds(10),
        elapsedSec: seconds(5),
        logLines: [
          { index: 0, text: "INFO ok", isRootCause: false, tapped: false },
          { index: 1, text: "ERR_NOT_IMPLEMENTED root 1", isRootCause: true, tapped: false },
          { index: 2, text: "ERR_NOT_IMPLEMENTED root 2", isRootCause: true, tapped: false },
          { index: 3, text: "ERR_NOT_IMPLEMENTED root 3", isRootCause: true, tapped: false },
        ],
        matchedCount: 0,
        requiredMatches: 3,
        phase: "triage",
      },
    },
  };
}

function createRevenueState(seed: number, withLatentBugs: boolean): GameState {
  const base = step(createInitialState(seed), { type: "Tick", dt: seconds(0.1) }).state;
  const firstTicketId = base.sprint.backlogOrder[0] ?? "t-01-blue-button";
  const secondTicketId = base.sprint.backlogOrder[1] ?? "t-02-less-blue";
  const latentBugs = withLatentBugs
    ? [
        {
          id: "bug_off_1",
          bugType: "off_by_one" as const,
          severity: "major" as const,
          ticketId: firstTicketId,
          introducedAtSec: seconds(10),
        },
        {
          id: "bug_off_2",
          bugType: "null_check" as const,
          severity: "critical" as const,
          ticketId: secondTicketId,
          introducedAtSec: seconds(20),
        },
      ]
    : [];

  return {
    ...base,
    product: {
      users: users(1_000),
      arr: arr(36_000),
      dollarsPerSec: dollars(10),
    },
    prod: {
      ...base.prod,
      latentBugs,
    },
  };
}

describe("computeOfflineCatchUp", () => {
  it("returns an immediate no-op when elapsedOfflineSec is below 30 s or invalid", () => {
    const state = createRevenueState(42, false);
    for (const invalid of [0, -10, 29.99, Number.NaN, Number.POSITIVE_INFINITY]) {
      const res = computeOfflineCatchUp(state, invalid);
      expect(res.state).toBe(state);
      expect(res.events).toEqual([]);
      expect(res.summary).toBeNull();
    }
  });

  it("accrues reduced-rate offline revenue and posts the Squawk digest", () => {
    const state = createRevenueState(101, false);
    const result = computeOfflineCatchUp(state, 600);
    expect(result.summary?.elapsedOfflineSec).toBe(600);
    expect(result.summary?.cappedSec).toBe(600);
    expect(result.summary?.dollarsEarned).toBeGreaterThan(0);
    expect(result.summary?.dollarsEarned).toBeLessThanOrEqual(state.product.dollarsPerSec * 600);
    expect(result.summary?.incidentsHandled).toBe(0);
    expect(result.summary?.incidentsUnhandled).toBe(0);
    expect(result.summary?.unreadMessages).toBeGreaterThan(0);
    expect(result.state.currencies.dollars).toBeGreaterThan(state.currencies.dollars);
    expect(result.state.stats.offlineCatchupsClaimed).toBe(state.stats.offlineCatchupsClaimed + 1);
    expect(result.events.some((ev) => ev.type === "SquawkMessagePosted")).toBe(true);
  });

  it("caps offline progress at 8 hours deterministically", () => {
    const state = createRevenueState(202, false);
    const eightHours = computeOfflineCatchUp(state, MAX_OFFLINE_CATCHUP_SEC);
    const twelveHours = computeOfflineCatchUp(state, 12 * 3600);
    expect(twelveHours.summary?.elapsedOfflineSec).toBe(12 * 3600);
    expect(twelveHours.summary?.cappedSec).toBe(MAX_OFFLINE_CATCHUP_SEC);
    expect(twelveHours.state).toEqual(eightHours.state);
    expect(twelveHours.summary?.dollarsEarned).toBe(eightHours.summary?.dollarsEarned);
  });

  it("costs users for offline incidents without the On-Call Bot", () => {
    const state = createRevenueState(777, true);
    const result = computeOfflineCatchUp(state, MAX_OFFLINE_CATCHUP_SEC);
    expect(result.summary?.incidentsUnhandled).toBeGreaterThan(0);
    expect(result.summary?.incidentsHandled).toBe(0);
    expect(result.summary?.usersLost).toBeGreaterThan(0);
    expect(result.state.product.users).toBeLessThan(state.product.users);
  });

  it("rolls offline incidents back with 0 user loss when the On-Call Bot is owned", () => {
    const state = withOnCallBot(createRevenueState(777, true));
    const result = computeOfflineCatchUp(state, MAX_OFFLINE_CATCHUP_SEC);
    expect(result.summary?.incidentsHandled).toBeGreaterThan(0);
    expect(result.summary?.incidentsUnhandled).toBe(0);
    expect(result.summary?.usersLost).toBe(0);
    expect(result.state.product.users).toBe(state.product.users);
  });

  it("leaves an incident open at save time for the player without the On-Call Bot", () => {
    const state = withPreexistingIncident(createRevenueState(88, false));
    const result = computeOfflineCatchUp(state, 300);
    expect(result.summary?.incidentsHandled).toBe(0);
    expect(result.state.events.activeEvent?.kind).toBe("incident");
    expect(result.state.stats.incidentsSurvived).toBe(state.stats.incidentsSurvived);
  });

  it("delegates an incident open at save time to core even with the On-Call Bot", () => {
    const state = withOnCallBot(withPreexistingIncident(createRevenueState(88, false)));
    const result = computeOfflineCatchUp(state, 300);
    expect(result.state.events.activeEvent?.kind).toBe("incident");
    expect(result.state.stats.incidentsSurvived).toBe(state.stats.incidentsSurvived);
  });

  it("never starts an Act boss whose trigger ticket is active while away", () => {
    const act2 = createDevActState(5, 2);
    const atAudit: GameState = {
      ...act2,
      product: { ...act2.product, users: users(1_000), dollarsPerSec: dollars(10) },
      sprint: { ...act2.sprint, activeTicketId: "t2-10-the-audit" },
    };
    expect(step(atAudit, { type: "Tick", dt: seconds(0.1) }).state.boss?.bossId).toBe(
      "act2_the_audit",
    );
    const result = computeOfflineCatchUp(atAudit, MAX_OFFLINE_CATCHUP_SEC);
    expect(result.state.boss).toBeNull();
    expect(result.events.some((ev) => ev.type === "BossStarted")).toBe(false);
  });

  it("never advances or expires an Act boss that was active at save time", () => {
    const act2 = createDevActState(6, 2);
    const atAudit: GameState = {
      ...act2,
      sprint: { ...act2.sprint, activeTicketId: "t2-10-the-audit" },
    };
    const fighting = step(atAudit, { type: "Tick", dt: seconds(0.1) }).state;
    expect(fighting.boss).not.toBeNull();
    const result = computeOfflineCatchUp(fighting, MAX_OFFLINE_CATCHUP_SEC);
    expect(result.state.boss).toEqual(fighting.boss);
    expect(result.state.defeatedBossIds).toEqual(fighting.defeatedBossIds);
    expect(result.events.some((ev) => ev.type === "BossCompleted")).toBe(false);
  });

  it("runs catch-up at the exact 30 s boundary", () => {
    const result = computeOfflineCatchUp(createRevenueState(55, false), MIN_OFFLINE_CATCHUP_SEC);
    expect(result.summary?.cappedSec).toBe(MIN_OFFLINE_CATCHUP_SEC);
    expect(result.summary?.dollarsEarned).toBeGreaterThan(0);
  });

  it("passes through the structured offline agent shipping report for Act 2+ agent automation only", () => {
    const base = createRevenueState(99, false);
    // Act 1 + auto_merge must NOT emit an offline agent report.
    const act1Only: GameState = {
      ...base,
      upgrades: { ...base.upgrades, tools: { ...base.upgrades.tools, auto_merge: 1 } },
    };
    expect(computeOfflineCatchUp(act1Only, 1800).summary?.agent).toBeUndefined();

    const automated: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      model: { ...base.model, activeModelId: "quill-agent" },
      upgrades: {
        ...base.upgrades,
        tools: { ...base.upgrades.tools, auto_merge: 1, auto_deploy: 1 },
      },
    };
    const result = computeOfflineCatchUp(automated, 1800);
    expect(result.summary?.agent).toBeDefined();
    expect(result.summary?.agent?.ticketsShipped).toBeGreaterThan(0);
    expect(result.summary?.agent?.headline).toContain("Teraflop Workstation shipped");
  });
});
