import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { step } from "../core/step";
import { arr, dollars, seconds, users } from "../core/units";
import {
  computeOfflineCatchUp,
  MAX_OFFLINE_CATCHUP_SEC,
  MIN_OFFLINE_CATCHUP_SEC,
  OFFLINE_RATE_FACTOR,
} from "./offline";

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

  it("accrues offline revenue via chunked core.step() at the reduced offline rate", () => {
    const state = createRevenueState(101, false);
    const elapsedSec = 600;
    const result = computeOfflineCatchUp(state, elapsedSec);

    expect(result.summary).not.toBeNull();
    expect(result.summary?.elapsedOfflineSec).toBe(elapsedSec);
    expect(result.summary?.cappedSec).toBe(elapsedSec);
    expect(result.summary?.incidentsHandled).toBe(0);

    const expectedEffectiveSec = elapsedSec * OFFLINE_RATE_FACTOR;
    const expectedDollars = state.product.dollarsPerSec * expectedEffectiveSec;
    expect(result.summary?.dollarsEarned).toBeGreaterThan(0);
    expect(result.summary?.dollarsEarned).toBeLessThanOrEqual(expectedDollars + 1);
    expect(result.state.clock.elapsedSec).toBeCloseTo(
      state.clock.elapsedSec + expectedEffectiveSec,
      4,
    );
  });

  it("caps offline progress at 8 hours and matches an exact 8-hour catch-up deterministically", () => {
    const state = createRevenueState(202, false);
    const eightHours = computeOfflineCatchUp(state, MAX_OFFLINE_CATCHUP_SEC);
    const twelveHours = computeOfflineCatchUp(state, 12 * 3600);

    expect(twelveHours.summary?.elapsedOfflineSec).toBe(12 * 3600);
    expect(twelveHours.summary?.cappedSec).toBe(MAX_OFFLINE_CATCHUP_SEC);
    expect(twelveHours.state).toEqual(eightHours.state);
    expect(twelveHours.summary?.dollarsEarned).toBe(eightHours.summary?.dollarsEarned);
  });

  it("handles offline incidents via rollback, counts unread Squawk messages, and stays fast", () => {
    const state = createRevenueState(777, true);
    const startMs = performance.now();
    const result = computeOfflineCatchUp(state, MAX_OFFLINE_CATCHUP_SEC);
    const elapsedMs = performance.now() - startMs;

    expect(result.summary).not.toBeNull();
    expect(result.summary?.incidentsHandled).toBeGreaterThan(0);
    expect(result.summary?.unreadMessages).toBeGreaterThan(0);
    expect(result.state.events.activeEvent).toBeNull();
    expect(result.state.product.users).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(500);
  });

  it("runs catch-up at the exact 30 s boundary", () => {
    const state = createRevenueState(55, false);
    const result = computeOfflineCatchUp(state, MIN_OFFLINE_CATCHUP_SEC);
    expect(result.summary).not.toBeNull();
    expect(result.summary?.cappedSec).toBe(MIN_OFFLINE_CATCHUP_SEC);
    expect(result.summary?.dollarsEarned).toBeGreaterThan(0);
  });

  it("auto-resolves a pre-existing active incident on offline catch-up", () => {
    const base = createRevenueState(88, false);
    const firstTicketId = base.sprint.backlogOrder[0] ?? "t-01-blue-button";
    const midIncident: GameState = {
      ...base,
      events: {
        ...base.events,
        activeEvent: {
          kind: "incident",
          id: "inc_preexisting",
          bugId: "bug_preexisting",
          ticketId: firstTicketId,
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

    const result = computeOfflineCatchUp(midIncident, 300);
    expect(result.summary).not.toBeNull();
    expect(result.summary?.incidentsHandled).toBe(1);
    expect(result.state.events.activeEvent).toBeNull();
    expect(result.state.stats.incidentsSurvived).toBe(base.stats.incidentsSurvived + 1);
  });
});
