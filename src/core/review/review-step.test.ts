import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../content/events";
import type { EditorHunk } from "../domain-types";
import { effectiveLinesPerReviewTap, hunkAcceptBountyDollars } from "../formulas";
import { parseSave, serializeSave } from "../save/save-codec";
import { validateEditorHunk } from "../save/validate-entities";
import { getDerivedStats } from "../selectors/selectors";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { dollars, ratio, seconds, tokens } from "../units";

function makeMultiLineHunk(
  lineCount = 5,
  bugLineIndex: number | null = null,
  bugType: "null_check" | "n_plus_one" = "null_check",
): EditorHunk {
  const lines = Array.from({ length: lineCount }, (_, idx) => ({
    lineNumber: idx + 1,
    kind: idx === bugLineIndex ? ("add" as const) : ("context" as const),
    text:
      idx === bugLineIndex
        ? "  return record.status;"
        : `  const v${String(idx)} = ${String(idx)};`,
    ...(idx === bugLineIndex
      ? { fixedText: "  return record?.status ?? null;", fixedKind: "add" as const }
      : {}),
  }));
  return {
    id: "hunk-step",
    laneIndex: 0,
    ticketId: "t-01-blue-button",
    templateId: "ht-act1-claim-lookup",
    filePath: "src/api/claims/claim-handler.ts",
    lines,
    status: "pending",
    streamProgress: ratio(1),
    bug:
      bugLineIndex === null
        ? null
        : {
            id: "bug-step",
            bugType,
            severity: "minor",
            lineIndex: bugLineIndex,
            tell: "Check dereference",
          },
    reviewedByPlayer: false,
    createdAtSec: seconds(0),
  };
}

function withHunk(base: GameState, hunk: EditorHunk): GameState {
  return { ...base, editor: { ...base.editor, hunks: [hunk] } };
}

function stepLine(state: GameState, hunkId = "hunk-step") {
  return step(state, { type: "ReviewStepLine", hunkId });
}

function rejected(commandType: string, reason: string) {
  return { type: "CommandRejected", commandType, reason };
}

describe("ReviewStepLine line-by-line review contract", () => {
  it("charges review token cost ONCE on first step, rejects when broke, and steps cleanly for XP ($0 cash)", () => {
    const base = createInitialState(21);
    const cost = CORE_TUNING.review.aiReviewTokenCost;
    const state0 = withHunk(base, makeMultiLineHunk(3, null));

    const broke = { ...state0, currencies: { ...state0.currencies, tokens: tokens(0) } };
    expect(stepLine(broke).events).toEqual([rejected("ReviewStepLine", "insufficient_tokens")]);

    const s1 = stepLine(state0);
    expect(s1.state.currencies.tokens).toBe(base.currencies.tokens - cost);
    expect(s1.state.editor.hunks[0]?.status).toBe("reviewing");
    expect(s1.state.editor.hunks[0]?.reviewedLines).toBe(1);
    expect(s1.state.editor.hunks[0]?.reviewPaid).toBe(true);
    expect(s1.events).toEqual([
      { type: "ReviewStarted", hunkId: "hunk-step" },
      {
        type: "ReviewLineChecked",
        hunkId: "hunk-step",
        reviewedLines: 1,
        totalLines: 3,
        tokensSpent: cost,
      },
    ]);

    const drained = { ...s1.state, currencies: { ...s1.state.currencies, tokens: tokens(0) } };
    const s2 = stepLine(drained);
    expect(s2.state.currencies.tokens).toBe(0);
    expect(s2.state.editor.hunks[0]?.reviewedLines).toBe(2);
    expect(s2.events).toEqual([
      { type: "ReviewLineChecked", hunkId: "hunk-step", reviewedLines: 2, totalLines: 3 },
    ]);

    const s3 = stepLine(s2.state);
    expect(s3.state.editor.hunks[0]?.status).toBe("accepted");
    expect(s3.state.editor.hunks[0]?.reviewedByPlayer).toBe(true);
    expect(s3.state.editor.hunks[0]?.reviewedLines).toBe(3);
    expect(s3.state.currencies.xp).toBe(CORE_TUNING.review.cleanReviewBaseXp);
    expect(s3.state.currencies.dollars).toBe(0);
    expect(s3.events.some((e) => e.type === "ReviewCompletedClean")).toBe(true);
    expect(
      s3.events.some(
        (e) => e.type === "HunkAccepted" && !e.viaLgtm && e.bountyDollars === dollars(0),
      ),
    ).toBe(true);
  });

  it("auto-catches a spottable bug when stepping across its lineIndex (+15 XP, Eagle Eye cash bounty, line fixed)", () => {
    const s1 = stepLine(withHunk(createInitialState(22), makeMultiLineHunk(4, 2)));
    const s2 = stepLine(s1.state);
    const s3 = stepLine(s2.state);
    expect(s1.state.editor.hunks[0]?.status).toBe("reviewing");
    expect(s2.state.editor.hunks[0]?.status).toBe("reviewing");
    expect(s3.state.editor.hunks[0]?.status).toBe("fixed");
    expect(s3.state.editor.hunks[0]?.bug).toBeNull();
    expect(s3.state.editor.hunks[0]?.reviewedByPlayer).toBe(true);
    expect(s3.state.editor.hunks[0]?.reviewedLines).toBe(3);
    expect(s3.state.editor.hunks[0]?.lines[2]?.text).toBe("  return record?.status ?? null;");
    expect(s3.state.currencies.xp).toBe(CORE_TUNING.review.eagleEyeBaseXp);
    expect(
      s3.events.some((e) => e.type === "HunkAccepted" && !e.viaLgtm && e.bountyDollars > 0),
    ).toBe(true);
    expect(s3.state.editor.comboCount).toBe(1);
    expect(
      s3.events.some(
        (e) =>
          e.type === "BugCaught" &&
          e.source === "review" &&
          e.xpEarned === CORE_TUNING.review.eagleEyeBaseXp,
      ),
    ).toBe(true);
    expect(s3.state.stats.bugsCaughtByReview).toBe(1);
  });

  it("passes over unspottable Act 2 perf bugs without catching until perf_eye is owned", () => {
    const base = createInitialState(23);
    const act2Base: GameState = {
      ...base,
      clock: { ...base.clock, act: 2 },
      stats: { ...base.stats, eagleEyeStreak: 3 },
      editor: {
        ...base.editor,
        hunks: [makeMultiLineHunk(2, 0, "n_plus_one")],
      },
    };

    const s1 = step(act2Base, { type: "ReviewStepLine", hunkId: "hunk-step" });
    expect(s1.state.editor.hunks[0]?.status).toBe("reviewing");
    const s2 = step(s1.state, { type: "ReviewStepLine", hunkId: "hunk-step" });
    expect(s2.state.editor.hunks[0]?.status).toBe("accepted");
    expect(s2.state.editor.hunks[0]?.bug?.bugType).toBe("n_plus_one");
    expect(s2.state.currencies.xp).toBe(0);
    expect(s2.state.stats.eagleEyeStreak).toBe(0);
    expect(s2.events.some((e) => e.type === "BugCaught")).toBe(false);

    // With perf_eye owned, the exact same hunk auto-catches on line 0
    const withPerfEye: GameState = {
      ...act2Base,
      upgrades: { ...act2Base.upgrades, skills: { perf_eye: 1 } },
    };
    const caught = step(withPerfEye, { type: "ReviewStepLine", hunkId: "hunk-step" });
    expect(caught.state.editor.hunks[0]?.status).toBe("fixed");
    expect(caught.state.editor.hunks[0]?.bug).toBeNull();
    expect(caught.events.some((e) => e.type === "BugCaught" && e.bugType === "n_plus_one")).toBe(
      true,
    );
  });

  it("scales inspected lines per tap with Speed Reading (+1/lv, zero dead levels) and catches bugs inside multi-line slices", () => {
    const base = createInitialState(24);
    const expectedByLevel = [1, 2, 3, 4, 5, 6, 7] as const;
    for (let lvl = 0; lvl < expectedByLevel.length; lvl += 1) {
      const s: GameState = {
        ...base,
        upgrades: { ...base.upgrades, skills: { review_speed: lvl } },
      };
      expect(effectiveLinesPerReviewTap(s)).toBe(expectedByLevel[lvl]);
      expect(getDerivedStats(s).linesPerReviewTap).toBe(expectedByLevel[lvl]);
    }

    const fastState: GameState = {
      ...base,
      upgrades: { ...base.upgrades, skills: { review_speed: 2 } },
      editor: { ...base.editor, hunks: [makeMultiLineHunk(6, 4)] },
    };
    const s1 = stepLine(fastState);
    expect(s1.state.editor.hunks[0]?.reviewedLines).toBe(3);
    expect(s1.state.editor.hunks[0]?.status).toBe("reviewing");

    const s2 = stepLine(s1.state);
    expect(s2.state.editor.hunks[0]?.status).toBe("fixed");
    expect(s2.state.editor.hunks[0]?.bug).toBeNull();
    expect(s2.events.some((e) => e.type === "BugCaught")).toBe(true);
  });

  it("allows mid-review bailout via AcceptHunk (LGTM) paying chunky cash bounty + streak", () => {
    const base = createInitialState(25);
    const withStreak: GameState = {
      ...withHunk(base, makeMultiLineHunk(5, 4)),
      stats: { ...base.stats, lgtmStreak: 2 },
    };
    const stepped = stepLine(withStreak);
    expect(stepped.state.editor.hunks[0]?.status).toBe("reviewing");
    expect(stepped.state.editor.hunks[0]?.reviewedLines).toBe(1);

    const expectedBounty = hunkAcceptBountyDollars(stepped.state, true);
    expect(expectedBounty).toBeGreaterThan(0);

    const bailed = step(stepped.state, { type: "AcceptHunk", hunkId: "hunk-step" });
    expect(bailed.state.editor.hunks[0]?.status).toBe("accepted");
    expect(bailed.state.currencies.dollars).toBe(expectedBounty);
    expect(bailed.state.stats.lgtmStreak).toBe(3);
    expect(bailed.state.reviewQueue).toHaveLength(1);
    expect(
      bailed.events.some(
        (e) => e.type === "HunkAccepted" && e.viaLgtm && e.bountyDollars === expectedBounty,
      ),
    ).toBe(true);

    const alreadyReviewed = withHunk(base, {
      ...makeMultiLineHunk(3),
      status: "reviewing",
      reviewedByPlayer: true,
    });
    expect(step(alreadyReviewed, { type: "AcceptHunk", hunkId: "hunk-step" }).events[0]).toEqual(
      rejected("AcceptHunk", "invalid_stage"),
    );
  });

  it("round-trips reviewedLines & reviewPaid in saves, hydrates legacy saves, and rejects invalid fields", () => {
    const base = createInitialState(26);
    const s1 = stepLine(withHunk(base, makeMultiLineHunk(4, null)));
    const parsed = parseSave(serializeSave(s1.state, 1_765_930_000_000));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.state.editor.hunks[0]?.reviewedLines).toBe(1);
    expect(parsed.value.state.editor.hunks[0]?.reviewPaid).toBe(true);

    const legacyRaw = makeMultiLineHunk(1, null);
    const legacyParsed = validateEditorHunk(legacyRaw, "hunk");
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      expect(legacyParsed.value.reviewedLines).toBeUndefined();
      expect(legacyParsed.value.reviewPaid).toBeUndefined();
    }
    for (const badLines of [-1, 1.5, 99, "1", Number.NaN]) {
      expect(validateEditorHunk({ ...legacyRaw, reviewedLines: badLines }, "hunk").ok).toBe(false);
    }
    for (const badPaid of ["true", 1, null]) {
      expect(validateEditorHunk({ ...legacyRaw, reviewPaid: badPaid }, "hunk").ok).toBe(false);
    }
  });

  it("rejects ReviewStepLine on missing or non-reviewable hunks and is free during Golden Prompt", () => {
    const base = createInitialState(27);
    expect(stepLine(base, "missing").events[0]).toEqual(rejected("ReviewStepLine", "not_found"));
    for (const badStatus of ["streaming", "accepted", "fixed"] as const) {
      const s = withHunk(base, { ...makeMultiLineHunk(2), status: badStatus });
      expect(stepLine(s).events[0]).toEqual(rejected("ReviewStepLine", "invalid_stage"));
    }
    const goldenBroke: GameState = {
      ...withHunk(base, makeMultiLineHunk(2, null)),
      currencies: { ...base.currencies, tokens: tokens(0) },
      events: {
        ...base.events,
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
    expect(stepLine(goldenBroke).events).toEqual([
      { type: "ReviewStarted", hunkId: "hunk-step" },
      { type: "ReviewLineChecked", hunkId: "hunk-step", reviewedLines: 1, totalLines: 2 },
    ]);
  });
});
