import { describe, expect, it } from "vitest";
import {
  buildOfflineSummaryModel,
  easeOutCubic,
  formatAwayDuration,
  formatTileValueAt,
  legacyOfflineToastText,
  OFFLINE_DIALOG_MIN_SEC,
  shouldShowOfflineDialog,
} from "./offline-summary-model";
import type { OfflineAgentInput, OfflineSummaryInput } from "./offline-summary-model";

const sampleAgent: OfflineAgentInput = {
  agentName: "Teraflop Workstation",
  elapsedSec: 8040,
  ticketsShipped: 4,
  hunksJudged: 52,
  dollarsFromShips: 40000,
  incidents: 2,
  incidentsHandled: 0,
  apologies: 14,
  features: [
    "Add dark mode to the 404 page",
    "AI-powered Contact us button",
    "Gamify the cookie banner",
    "Overflow fourth feature",
  ],
};

const sampleSummary: OfflineSummaryInput = {
  cappedSec: 8040,
  dollarsEarned: 8200,
  unreadMessages: 12,
  incidentsHandled: 0,
  usersLost: 40,
  agent: sampleAgent,
};

describe("offline-summary-model", () => {
  it("gates the rich dialog on >= 2 minutes away and a non-null agent report", () => {
    expect(shouldShowOfflineDialog(sampleSummary)).toBe(true);
    expect(shouldShowOfflineDialog({ ...sampleSummary, agent: null })).toBe(false);
    expect(
      shouldShowOfflineDialog({ ...sampleSummary, cappedSec: OFFLINE_DIALOG_MIN_SEC - 1 }),
    ).toBe(false);
  });

  it("formats away durations and legacy toast fallbacks cleanly", () => {
    expect(formatAwayDuration(120)).toBe("2m");
    expect(formatAwayDuration(3600)).toBe("1h");
    expect(formatAwayDuration(8040)).toBe("2h 14m");
    expect(
      legacyOfflineToastText({
        cappedSec: 300,
        dollarsEarned: 1500,
        unreadMessages: 4,
        incidentsHandled: 2,
        usersLost: 15,
      }),
    ).toBe("+$1.50K · 4 unread · On-Call Bot fixed 2 incidents · -15 users");
  });

  it("builds the hero sentence, 4 stat tiles, CTA, and caps features at 3", () => {
    const model = buildOfflineSummaryModel(sampleSummary, sampleAgent);
    expect(model.durationLabel).toBe("2h 14m");
    expect(model.heroSpoken).toBe(
      "Teraflop Workstation shipped 4 tickets, earned $48.2K, broke prod twice, and apologized 14 times.",
    );
    expect(model.totalDollars).toBe(48200);
    expect(model.ctaLabel).toBe("Back to work (+$48.2K)");
    expect(model.features).toHaveLength(3);
    expect(model.tiles.map((t) => [t.id, t.tone, t.targetValue])).toEqual([
      ["shipped", "default", 4],
      ["earned", "money", 48200],
      ["incidents", "danger", 2],
      ["apologies", "default", 14],
    ]);
  });

  it("switches incident tile to On-Call Bot or all-green and omits 0 apologies", () => {
    const cleanAgent: OfflineAgentInput = {
      ...sampleAgent,
      ticketsShipped: 1,
      incidents: 0,
      incidentsHandled: 0,
      apologies: 0,
    };
    const clean = buildOfflineSummaryModel(sampleSummary, cleanAgent);
    expect(clean.heroSpoken).toBe(
      "Teraflop Workstation shipped 1 ticket, earned $48.2K, and didn't break anything (suspicious).",
    );
    expect(clean.tiles[2]).toMatchObject({ id: "incidents", tone: "ok", sub: "all green" });

    const botAgent: OfflineAgentInput = { ...sampleAgent, incidents: 1, incidentsHandled: 1 };
    const bot = buildOfflineSummaryModel(sampleSummary, botAgent);
    expect(bot.heroSpoken).toContain("broke prod once");
    expect(bot.tiles[2]).toMatchObject({
      id: "incidents",
      tone: "ok",
      label: "rolled back",
      sub: "On-Call Bot",
    });
  });

  it("interpolates stat tile values smoothly from 0 to target", () => {
    const model = buildOfflineSummaryModel(sampleSummary, sampleAgent);
    const earned = model.tiles[1];
    expect(earned).toBeDefined();
    if (earned !== undefined) {
      expect(formatTileValueAt(earned, 0)).toBe("$0");
      expect(formatTileValueAt(earned, 1)).toBe("$48.2K");
    }
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 5);
    expect(easeOutCubic(1)).toBe(1);
  });
});
