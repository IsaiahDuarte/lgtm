import { describe, expect, it } from "vitest";
import type { EditorHunk } from "../domain-types";
import { createInitialState } from "../state";
import { ratio, seconds } from "../units";
import {
  PRIYA_SKIP_BOILERPLATE_TRUST,
  recordBugCatchForTeach,
  recordCleanShipForPriya,
  recordPriyaCaughtBug,
  respondTeachOffer,
  teachThresholdForBugType,
  tryLintAutoFixHunk,
} from "./teach-the-bot";

function makeBuggyHunk(bugType: "null_check" | "stub"): EditorHunk {
  return {
    id: "h-lint-1",
    laneIndex: 0,
    ticketId: "t-01-blue-button",
    templateId: "ht-1",
    filePath: "src/claims.ts",
    lines: [
      {
        lineNumber: 1,
        kind: "add",
        text: "return record.amount;",
        fixedText: "return record?.amount ?? 0;",
        fixedKind: "add",
      },
    ],
    status: "streaming",
    streamProgress: ratio(0),
    bug: { id: "bug-1", bugType, severity: "minor", lineIndex: 0, tell: "Null deref" },
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
    riskTag: "logic",
  };
}

describe("V9 Teach-the-Bot lint rule engine and Priya trust", () => {
  it("queues offer after 3 mechanical or 5 semantic catches, unlocks on accept, and auto-fixes future hunks", () => {
    expect(teachThresholdForBugType("null_check")).toBe(3);
    expect(teachThresholdForBugType("stub")).toBe(5);

    let state = createInitialState(101);
    for (let i = 0; i < 2; i += 1) {
      state = recordBugCatchForTeach(state, "null_check").state;
      expect(state.v9.teach.pendingOffer).toBeNull();
    }

    const third = recordBugCatchForTeach(state, "null_check");
    expect(third.state.v9.teach.pendingOffer?.bugType).toBe("null_check");
    expect(third.events.some((e) => e.type === "TeachOfferQueued")).toBe(true);

    // Queue a second offer (5 catches of semantic bug "stub") while first is pending
    let queued = third.state;
    for (let i = 0; i < 5; i += 1) {
      queued = recordBugCatchForTeach(queued, "stub").state;
    }
    expect(queued.v9.teach.queuedOffers).toEqual(["stub"]);

    // Accepting unlocks null_check rule AND promotes stub offer
    const accepted = respondTeachOffer(queued, true);
    expect(accepted.state.v9.teach.unlockedBugTypes).toContain("null_check");
    expect(accepted.state.v9.teach.pendingOffer?.bugType).toBe("stub");
    expect(accepted.events.some((e) => e.type === "TeachRuleUnlocked")).toBe(true);
    expect(accepted.events.some((e) => e.type === "TeachOfferQueued" && e.bugType === "stub")).toBe(
      true,
    );

    // Future matching hunk auto-fixes before reaching player with lint metadata + small XP
    const xpBefore = accepted.state.currencies.xp;
    const linted = tryLintAutoFixHunk(accepted.state, makeBuggyHunk("null_check"));
    expect(linted.hunk.bug).toBeNull();
    expect(linted.hunk.autoFixedByRule).toBeTruthy();
    expect(linted.hunk.lines[0]?.text).toBe("return record?.amount ?? 0;");
    expect(linted.state.currencies.xp).toBeGreaterThan(xpBefore);
    expect(linted.state.v9.teach.autoFixedCount).toBe(1);
    expect(linted.events.some((e) => e.type === "LintAutoFixedHunk")).toBe(true);

    // Non-unlocked bug type passes through untouched
    const untouched = tryLintAutoFixHunk(linted.state, makeBuggyHunk("stub"));
    expect(untouched.hunk.bug?.bugType).toBe("stub");
    expect(untouched.events).toEqual([]);
  });

  it("tracks Priya caught-bug count and unlocks Priya boilerplate skip at high trust", () => {
    let state = createInitialState(102);
    for (let i = 0; i < 13; i += 1) {
      state = recordCleanShipForPriya(state).state;
    }
    expect(state.v9.teach.priyaTrust).toBeGreaterThanOrEqual(PRIYA_SKIP_BOILERPLATE_TRUST);
    expect(state.v9.teach.priyaSkipsBoilerplate).toBe(true);

    const bounced = recordPriyaCaughtBug(state);
    expect(bounced.state.v9.teach.priyaCaughtCount).toBe(1);
    expect(bounced.state.v9.teach.priyaTrust).toBeLessThan(state.v9.teach.priyaTrust);
    expect(bounced.events.some((e) => e.type === "PriyaTrustChanged")).toBe(true);
  });

  it("handles declining offers, skipping already-unlocked queued offers, empty rejections, and max-trust no-ops", () => {
    const base = createInitialState(103);
    expect(respondTeachOffer(base, true).events[0]?.type).toBe("CommandRejected");

    let state = base;
    for (let i = 0; i < 3; i += 1) state = recordBugCatchForTeach(state, "null_check").state;
    for (let i = 0; i < 3; i += 1) state = recordBugCatchForTeach(state, "off_by_one").state;
    // Mark queued bug already unlocked to exercise recursive skip in promoteQueuedOffer
    const withUnlockedQueued = {
      ...state,
      v9: {
        ...state.v9,
        teach: {
          ...state.v9.teach,
          unlockedBugTypes: ["off_by_one" as const],
          queuedOffers: ["off_by_one" as const, "stub" as const],
        },
      },
    };
    const declined = respondTeachOffer(withUnlockedQueued, false);
    expect(declined.state.v9.teach.pendingOffer?.bugType).toBe("stub");
    expect(declined.events.some((e) => e.type === "TeachRuleUnlocked")).toBe(false);

    // Max-trust clean ship produces no-op trust event
    const maxTrust = {
      ...base,
      v9: {
        ...base.v9,
        teach: { ...base.v9.teach, priyaTrust: 100, priyaSkipsBoilerplate: true },
      },
    };
    expect(recordCleanShipForPriya(maxTrust).events).toEqual([]);
  });
});
