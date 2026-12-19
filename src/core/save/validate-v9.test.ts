import { describe, expect, it } from "vitest";
import { createInitialV9State } from "../state-v9";
import { validateV9Section } from "./validate-v9";
import {
  hydrateEndlessOrgState,
  hydrateEscalations,
  hydrateRoleSeats,
  hydrateRoutingMap,
} from "./validate-v9-parts";

describe("V9 save validation and lenient hydration (validate-v9 & validate-v9-parts)", () => {
  it("hydrates valid rich V9 payloads across teach, org, escalations, OKR, draft, and squads", () => {
    const defaults = createInitialV9State();
    const raw = {
      promptLatchActive: true,
      collapsedBoilerplateReview: false,
      teach: {
        catchesByBugType: { null_check: 4.9, stub: -1, bogus: 5 },
        pendingOffer: { ruleId: "rule-null", bugType: "null_check", offeredAtSec: 120 },
        queuedOffers: ["stub", "stub", "not_a_bug"],
        unlockedRuleIds: ["rule-1", "rule-1", "", 42],
        unlockedBugTypes: ["off_by_one", "off_by_one", null],
        autoFixedCount: 7,
        priyaCaughtCount: 2,
        priyaTrust: 75,
        priyaSkipsBoilerplate: true,
      },
      org: {
        seats: [
          { seatId: "seat-coder-1", role: "coder", tier: "workhorse", enabled: true },
          { seatId: "", role: "invalid", tier: "bogus", enabled: false },
          "skip-non-object",
        ],
        routing: {
          boilerplate: "ship_it",
          feature: "two_key",
          risky: "gatekeeper",
          migration: "fan_out",
        },
        escalations: [
          {
            id: "esc-1",
            reason: "reviewer_disagreement",
            ticketId: "t3-01",
            hunkId: "h-1",
            filePath: "src/a.ts",
            agentTier: "heavy",
            confidencePct: 68,
            suspectedBugType: "null_check",
            summary: "Disagreement",
            createdAtSec: 40,
            playbook: "two_key",
          },
          { id: "esc-2", ticketId: "t3-02", hunkId: "", suspectedBugType: "bogus" },
          { id: "", ticketId: "t3-03" },
          "not-an-object",
        ],
        fineTuneLevel: 3,
        escalationsResolved: 5,
        fixerIncidentsHandled: 2,
        lastEscalationAtSec: 95,
      },
      endless: {
        okr: {
          quarterIndex: 2,
          okrId: "okr-q2",
          title: "Zero Sev-1",
          mutatorId: "strict_sla",
          durationSec: 180,
          remainingSec: 110,
          progress: 4,
          target: 10,
          streak: 1,
          completedQuarters: 1,
          failedIncidentsInQuarter: 0,
        },
        postmortemDraft: {
          id: "pm-1",
          incidentId: "inc-1",
          options: ["perk-a", "perk-b", "perk-c", "perk-d", ""],
          createdAtSec: 200,
        },
        pickedPostmortemPerks: ["perk-a", "", 99],
        activeSquadIndex: 1,
        squads: [
          { id: "sq-1", name: "Alpha", seats: [], routing: null },
          { id: "", name: "", seats: [{ seatId: "s1", role: "fixer", tier: null, enabled: true }] },
          "bad-squad",
        ],
        endlessBossIndex: 2,
        nextEndlessBossAtShipCount: 24,
      },
    };
    const hydrated = validateV9Section(raw, defaults);
    expect(hydrated.promptLatchActive).toBe(true);
    expect(hydrated.collapsedBoilerplateReview).toBe(false);
    expect(hydrated.teach.catchesByBugType).toEqual({ null_check: 4 });
    expect(hydrated.teach.pendingOffer?.ruleId).toBe("rule-null");
    expect(hydrated.teach.queuedOffers).toEqual(["stub"]);
    expect(hydrated.teach.unlockedRuleIds).toEqual(["rule-1"]);
    expect(hydrated.org.seats).toHaveLength(2);
    expect(hydrated.org.seats[1]?.seatId).toBe("seat-2");
    expect(hydrated.org.seats[1]?.tier).toBeNull();
    expect(hydrated.org.escalations).toHaveLength(2);
    expect(hydrated.org.escalations[1]?.filePath).toBe("src/app.ts");
    expect(hydrated.org.escalations[1]?.suspectedBugType).toBeNull();
    expect(hydrated.org.lastEscalationAtSec).toBe(95);
    expect(hydrated.endless.okr?.okrId).toBe("okr-q2");
    expect(hydrated.endless.postmortemDraft?.options).toEqual(["perk-a", "perk-b", "perk-c"]);
    expect(hydrated.endless.pickedPostmortemPerks).toEqual(["perk-a"]);
    expect(hydrated.endless.squads).toHaveLength(2);
    expect(hydrated.endless.squads[1]?.id).toBe("squad-2");
    expect(hydrated.endless.activeSquadIndex).toBe(1);
    expect(hydrated.endless.nextEndlessBossAtShipCount).toBe(24);
  });

  it("falls back safely on non-object, empty, invalid, and oversized V9 save slices", () => {
    const defaults = createInitialV9State();
    expect(validateV9Section(null, defaults)).toEqual(defaults);
    expect(validateV9Section("bad", defaults)).toEqual(defaults);

    const emptySubsections = validateV9Section(
      {
        teach: "invalid",
        org: "invalid",
        endless: "invalid",
      },
      defaults,
    );
    expect(emptySubsections.teach).toEqual(defaults.teach);
    expect(emptySubsections.org).toEqual(defaults.org);
    expect(emptySubsections.endless).toEqual(defaults.endless);

    const invalidInner = validateV9Section(
      {
        teach: {
          catchesByBugType: null,
          pendingOffer: { ruleId: "", bugType: "bogus" },
          queuedOffers: null,
          unlockedRuleIds: null,
          unlockedBugTypes: null,
        },
        org: { lastEscalationAtSec: -5 },
        endless: {
          okr: { okrId: "" },
          postmortemDraft: { id: "pm", incidentId: "inc", options: ["", 123] },
          squads: ["bad-only"],
          nextEndlessBossAtShipCount: 0,
        },
      },
      defaults,
    );
    expect(invalidInner.teach.pendingOffer).toBeNull();
    expect(invalidInner.org.lastEscalationAtSec).toBeNull();
    expect(invalidInner.endless.okr).toBeNull();
    expect(invalidInner.endless.postmortemDraft).toBeNull();
    expect(invalidInner.endless.squads).toEqual(defaults.endless.squads);
    expect(invalidInner.endless.nextEndlessBossAtShipCount).toBe(
      defaults.endless.nextEndlessBossAtShipCount,
    );
  });

  it("caps role seats at 8, escalations at 20, and handles partial OKR/squad fallbacks", () => {
    const defaults = createInitialV9State();
    expect(hydrateRoleSeats(["bad"], defaults.org.seats)).toEqual(defaults.org.seats);
    expect(hydrateRoleSeats([], defaults.org.seats)).toEqual(defaults.org.seats);
    const twelveSeats = Array.from({ length: 12 }, (_, i) => ({
      seatId: `s-${String(i)}`,
      role: "coder",
      tier: "fast",
      enabled: true,
    }));
    expect(hydrateRoleSeats(twelveSeats, defaults.org.seats)).toHaveLength(8);
    expect(hydrateRoutingMap("bad", defaults.org.routing)).toEqual(defaults.org.routing);

    expect(hydrateEscalations("bad")).toEqual([]);
    const twentyFiveEscs = Array.from({ length: 25 }, (_, i) => ({
      id: `esc-${String(i)}`,
      ticketId: "t3-01",
    }));
    expect(hydrateEscalations(twentyFiveEscs)).toHaveLength(20);

    const partialEndless = hydrateEndlessOrgState(
      {
        okr: { okrId: "okr-minimal" },
        postmortemDraft: { id: "pm", incidentId: "", options: ["a"] },
      },
      { ...defaults.endless, squads: [] },
    );
    expect(partialEndless.okr?.title).toBe("okr-minimal");
    expect(partialEndless.okr?.mutatorId).toBe("none");
    expect(partialEndless.postmortemDraft).toBeNull();
  });
});
