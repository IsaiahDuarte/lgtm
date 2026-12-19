import type { Command } from "../../src/core/commands";
import { CORE_TUNING } from "../../src/core/content/events";
import type { IncidentState, PullRequest } from "../../src/core/domain-types";
import { createRng } from "../../src/core/rng";
import type { RngState } from "../../src/core/rng";
import type { GameState } from "../../src/core/state";
import { ratio } from "../../src/core/units";
import type { V9BotMemory } from "./bot-v9";
import type { PersonalityConfig } from "./types";

/** Mutable bot-local memory kept strictly separate from pure GameState and state.rng. */
export interface BotMemory {
  rngState: RngState;
  busyUntilSec: number;
  seenGoldenPromptId: string | null;
  goldenReactAtSec: number;
  seenIncidentId: string | null;
  incidentNextActionAtSec: number;
  incidentDecoyPending: boolean;
  seenDmId: string | null;
  dmReactAtSec: number;
  seenPrActionAtSec: Record<string, number>;
  hunkChoice: Record<string, "review" | "lgtm">;
  reviewReadyAtSec: Record<string, number>;
  seenAct1BossKey: string | null;
  act1BossNextActionAtSec: number;
  readonly v9: V9BotMemory;
}

/** Draws a deterministic boolean from bot-local RNG without touching core state.rng. */
export function drawBotChance(bot: BotMemory, probability: number): boolean {
  const rng = createRng(bot.rngState);
  const roll = rng.nextChance(ratio(probability));
  bot.rngState = roll.rng.state;
  return roll.value;
}

/** Models human incident log triage at B/A-tier MTTR and picks Rollback or Hotfix. */
export function decideIncidentCommand(
  state: GameState,
  incident: IncidentState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  const now = state.clock.elapsedSec;
  const costs = config.humanCosts;
  if (bot.seenIncidentId !== incident.id) {
    bot.seenIncidentId = incident.id;
    bot.incidentDecoyPending = drawBotChance(bot, costs.incidentDecoyMistakeChance);
    bot.incidentNextActionAtSec = now + costs.bannerReactionSec + costs.incidentTriageLineSec;
    return null;
  }
  if (now < bot.incidentNextActionAtSec) return null;
  if (incident.phase === "choose_resolution") {
    bot.busyUntilSec = now + costs.tapDelaySec;
    return { type: "IncidentChooseResolution", resolution: config.incidentResolution };
  }
  const canMistakeNow = incident.requiredMatches <= 1 || incident.matchedCount >= 1;
  if (bot.incidentDecoyPending && canMistakeNow) {
    const decoy = incident.logLines.find((line) => !line.isRootCause && !line.tapped);
    if (decoy !== undefined) {
      bot.incidentDecoyPending = false;
      bot.incidentNextActionAtSec = now + costs.tapDelaySec + costs.incidentTriageLineSec * 0.5;
      return { type: "IncidentTapLogLine", lineIndex: decoy.index };
    }
  }
  const rootLine = incident.logLines.find((line) => line.isRootCause && !line.tapped);
  if (rootLine === undefined) return null;
  const isFinalRoot = incident.matchedCount + 1 >= incident.requiredMatches;
  bot.incidentNextActionAtSec =
    now + (isFinalRoot ? costs.incidentResolutionPickSec : costs.incidentTriageLineSec);
  return { type: "IncidentTapLogLine", lineIndex: rootLine.index };
}

/** Reacts to a drifting Golden Prompt banner after human banner reaction delay. */
export function decideGoldenPromptCommand(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  const active = state.events.activeEvent;
  if (active?.kind !== "golden_prompt" || active.phase !== "drifting") return null;
  const now = state.clock.elapsedSec;
  if (bot.seenGoldenPromptId !== active.id) {
    bot.seenGoldenPromptId = active.id;
    bot.goldenReactAtSec = now + config.humanCosts.bannerReactionSec;
    return null;
  }
  if (now < bot.goldenReactAtSec) return null;
  bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
  return { type: "TapGoldenPrompt" };
}

function buildPrAction(
  state: GameState,
  pr: PullRequest,
  bot: BotMemory,
  now: number,
  reactionSec: number,
): Command | null {
  const isManual = pr.status === "waiting_manual";
  const isFixableBounce =
    pr.status === "bounced" &&
    state.currencies.tokens >= CORE_TUNING.pipeline.bouncedPrFixTokenCost;
  if (!isManual && !isFixableBounce) return null;

  const key = `${pr.id}:${pr.stage}:${pr.status}`;
  const seenAt = bot.seenPrActionAtSec[key];
  if (seenAt === undefined) {
    bot.seenPrActionAtSec[key] = now;
    return null;
  }
  if (now - seenAt < reactionSec) return null;
  return isManual
    ? { type: "ManualAdvancePr", prId: pr.id }
    : { type: "FixBouncedPr", prId: pr.id };
}

/** Advances waiting manual PRs or fixes bounced PRs after human reaction delay. */
export function decidePrCommand(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  const now = state.clock.elapsedSec;
  for (const pr of state.pipeline.pullRequests) {
    const cmd = buildPrAction(state, pr, bot, now, config.humanCosts.bannerReactionSec);
    if (cmd !== null) {
      bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
      return cmd;
    }
  }
  return null;
}

/** Answers pending coworker Squawk DM decisions according to personality preferences. */
export function decideDmCommand(
  state: GameState,
  bot: BotMemory,
  config: PersonalityConfig,
): Command | null {
  const dm = state.squawk.pendingDmDecision;
  if (dm === null) return null;
  const now = state.clock.elapsedSec;
  if (bot.seenDmId !== dm.id) {
    bot.seenDmId = dm.id;
    bot.dmReactAtSec = now + config.humanCosts.bannerReactionSec;
    return null;
  }
  if (now < bot.dmReactAtSec) return null;
  bot.busyUntilSec = now + config.humanCosts.tapDelaySec;
  const accept =
    dm.kind === "eod_demo" ||
    (dm.kind === "review_request" && config.acceptReviewRequestDm) ||
    (dm.kind === "skip_tests" && config.acceptSkipTestsDm);
  return { type: "SquawkAnswerDm", decisionId: dm.id, accept };
}
