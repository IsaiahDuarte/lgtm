import { CORE_TUNING } from "../content/events";
import type { BugCatcher, BugType, HunkBug, PullRequest } from "../domain-types";
import { checkMilestones } from "../economy/milestones";
import type { DomainEvent } from "../events";
import { getTicketDef } from "../progression/tickets";
import { triggerSquawk } from "../squawk/squawk";
import type { GameState } from "../state";
import { mergeResult, reject } from "../step-result";
import type { StepResult } from "../step-result";
import { seconds, tokens } from "../units";

const FIRST_BOUNCE_BEAT_ID = "first_pr_bounced_seen";

/** Replaces a single PR by ID inside state.pipeline.pullRequests. */
export function replacePr(state: GameState, updated: PullRequest): GameState {
  return {
    ...state,
    pipeline: {
      ...state.pipeline,
      pullRequests: state.pipeline.pullRequests.map((item) =>
        item.id === updated.id ? updated : item,
      ),
    },
  };
}

/** Bounces a PR back from CI or review, updating stats and first-bounce Squawk beat. */
export function bouncePr(
  state: GameState,
  pr: PullRequest,
  bugType: BugType | null,
  caughtBy: BugCatcher,
  isFlaky: boolean,
): StepResult {
  const bouncedPr: PullRequest = {
    ...pr,
    status: "bounced",
    stageRemainingSec: seconds(0),
    bounce: { bugType, caughtBy, isFlaky },
  };
  let next = replacePr(state, bouncedPr);
  if (caughtBy === "ci" && !isFlaky) {
    next = { ...next, stats: { ...next.stats, bugsCaughtByCi: next.stats.bugsCaughtByCi + 1 } };
  }
  const events: DomainEvent[] = [{ type: "PrBounced", prId: pr.id, bugType, caughtBy, isFlaky }];
  if (!isFlaky && bugType !== null && !next.story.firedBeatIds.includes(FIRST_BOUNCE_BEAT_ID)) {
    next = {
      ...next,
      story: { ...next.story, firedBeatIds: [...next.story.firedBeatIds, FIRST_BOUNCE_BEAT_ID] },
    };
    const sq = triggerSquawk(
      next,
      { kind: "first_pr_bounced" },
      { bugType, ticketTitle: getTicketDef(pr.ticketId).title },
    );
    next = sq.state;
    events.push(...sq.events);
  }
  return mergeResult(events, checkMilestones(next));
}

function removeOneMatchingBug(bugs: readonly HunkBug[], bugType: BugType): readonly HunkBug[] {
  const idx = bugs.findIndex((bug) => bug.bugType === bugType);
  if (idx < 0) return bugs;
  return [...bugs.slice(0, idx), ...bugs.slice(idx + 1)];
}

/** Spends tokens to fix a bounced PR (removing a bug only when !isFlaky) and restarts CI. */
export function fixBouncedPr(state: GameState, prId: string): StepResult {
  const pr = state.pipeline.pullRequests.find((item) => item.id === prId);
  if (pr === undefined) return reject(state, "FixBouncedPr", "not_found");
  if (pr.status !== "bounced" || pr.bounce === null) {
    return reject(state, "FixBouncedPr", "invalid_state");
  }
  const cost = CORE_TUNING.pipeline.bouncedPrFixTokenCost;
  if (state.currencies.tokens < cost) {
    return reject(state, "FixBouncedPr", "insufficient_tokens");
  }

  const nextBugs =
    !pr.bounce.isFlaky && pr.bounce.bugType !== null
      ? removeOneMatchingBug(pr.bugs, pr.bounce.bugType)
      : pr.bugs;
  const fixedPr: PullRequest = {
    ...pr,
    stage: "ci",
    status: "active",
    stageDurationSec: CORE_TUNING.pipeline.ciStageDurationSec,
    stageRemainingSec: CORE_TUNING.pipeline.ciStageDurationSec,
    ciChecksPassed: 0,
    bugs: nextBugs,
    bounce: null,
  };
  const ticketNumber = getTicketDef(fixedPr.ticketId).number;
  return {
    state: {
      ...replacePr(state, fixedPr),
      currencies: {
        ...state.currencies,
        tokens: tokens(Math.max(0, state.currencies.tokens - cost)),
      },
    },
    events: [{ type: "PrStageEntered", prId: fixedPr.id, ticketNumber, stage: "ci" }],
  };
}
