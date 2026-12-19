import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  EventsState,
  PipelineState,
  ProdState,
  SettingsState,
  StoryState,
  TutorialState,
} from "../state";
import { ratio, seconds } from "../units";
import {
  readBool,
  readClampedInt,
  readFinite,
  readNonNeg,
  readNullableNonNeg,
  readStrArray,
  validateArray,
} from "./guard-utils";
import type { SaveParseError } from "./guard-utils";
export { validateEditor } from "./validate-editor-state";
import {
  validateActiveChallenge,
  validateActiveEvent,
  validatePendingWarning,
} from "./validate-events";
import {
  validateGitCommit,
  validateLatentBug,
  validatePullRequest,
  validateRolledBackTicket,
} from "./validate-pipeline";

/** Validates PipelineState. */
export function validatePipeline(
  raw: Record<string, unknown> | undefined,
  defaults: PipelineState,
): Result<PipelineState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const pullRequests =
    raw["pullRequests"] === undefined
      ? ok(defaults.pullRequests)
      : validateArray(raw["pullRequests"], "pipeline.pullRequests", validatePullRequest);
  if (!pullRequests.ok) return pullRequests;
  const gitHistory =
    raw["gitHistory"] === undefined
      ? ok(defaults.gitHistory)
      : validateArray(raw["gitHistory"], "pipeline.gitHistory", validateGitCommit);
  if (!gitHistory.ok) return gitHistory;
  return ok({ pullRequests: pullRequests.value, gitHistory: gitHistory.value });
}

/** Validates ProdState. */
export function validateProd(
  raw: Record<string, unknown> | undefined,
  defaults: ProdState,
): Result<ProdState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const latentBugs =
    raw["latentBugs"] === undefined
      ? ok(defaults.latentBugs)
      : validateArray(raw["latentBugs"], "prod.latentBugs", validateLatentBug);
  if (!latentBugs.ok) return latentBugs;
  const rolledBack =
    raw["rolledBack"] === undefined
      ? ok(defaults.rolledBack)
      : validateArray(raw["rolledBack"], "prod.rolledBack", validateRolledBackTicket);
  if (!rolledBack.ok) return rolledBack;
  const coverageDebt = readFinite(raw, "coverageDebt", defaults.coverageDebt, "prod.coverageDebt");
  if (!coverageDebt.ok) return coverageDebt;
  return ok({
    latentBugs: latentBugs.value,
    rolledBack: rolledBack.value,
    coverageDebt: ratio(coverageDebt.value),
  });
}

type EventScheduleSlice = Pick<
  EventsState,
  "nextGoldenPromptAtSec" | "lastIncidentAtSec" | "layoffBlitzRemainingSec"
>;

function validateEventSchedules(
  raw: Record<string, unknown>,
  defaults: EventsState,
): Result<EventScheduleSlice, SaveParseError> {
  const nextGolden = readNonNeg(
    raw,
    "nextGoldenPromptAtSec",
    defaults.nextGoldenPromptAtSec,
    "events.nextGoldenPromptAtSec",
  );
  if (!nextGolden.ok) return nextGolden;
  const lastIncident = readNullableNonNeg(
    raw,
    "lastIncidentAtSec",
    defaults.lastIncidentAtSec,
    "events.lastIncidentAtSec",
  );
  if (!lastIncident.ok) return lastIncident;
  const blitz = readNonNeg(
    raw,
    "layoffBlitzRemainingSec",
    defaults.layoffBlitzRemainingSec,
    "events.layoffBlitzRemainingSec",
  );
  if (!blitz.ok) return blitz;
  return ok({
    nextGoldenPromptAtSec: seconds(nextGolden.value),
    lastIncidentAtSec: lastIncident.value === null ? null : seconds(lastIncident.value),
    layoffBlitzRemainingSec: seconds(blitz.value),
  });
}

/** Validates EventsState. */
export function validateEvents(
  raw: Record<string, unknown> | undefined,
  defaults: EventsState,
): Result<EventsState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const activeEvent =
    raw["activeEvent"] === undefined
      ? ok(defaults.activeEvent)
      : validateActiveEvent(raw["activeEvent"], "events.activeEvent");
  if (!activeEvent.ok) return activeEvent;
  const pendingWarning =
    raw["pendingWarning"] === undefined
      ? ok(defaults.pendingWarning)
      : validatePendingWarning(raw["pendingWarning"], "events.pendingWarning");
  if (!pendingWarning.ok) return pendingWarning;
  const activeChallenge =
    raw["activeChallenge"] === undefined
      ? ok(defaults.activeChallenge)
      : validateActiveChallenge(raw["activeChallenge"], "events.activeChallenge");
  if (!activeChallenge.ok) return activeChallenge;
  const schedules = validateEventSchedules(raw, defaults);
  if (!schedules.ok) return schedules;
  return ok({
    activeEvent: activeEvent.value,
    pendingWarning: pendingWarning.value,
    activeChallenge: activeChallenge.value,
    ...schedules.value,
  });
}

/** Validates StoryState. */
export function validateStory(
  raw: Record<string, unknown> | undefined,
  defaults: StoryState,
): Result<StoryState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const firedBeatIds = readStrArray(
    raw,
    "firedBeatIds",
    defaults.firedBeatIds,
    "story.firedBeatIds",
  );
  if (!firedBeatIds.ok) return firedBeatIds;
  const layoffsOccurred = readBool(
    raw,
    "layoffsOccurred",
    defaults.layoffsOccurred,
    "story.layoffsOccurred",
  );
  if (!layoffsOccurred.ok) return layoffsOccurred;
  const blitzShipped = readClampedInt(
    raw,
    "layoffBlitzTicketsShipped",
    defaults.layoffBlitzTicketsShipped,
    "story.layoffBlitzTicketsShipped",
    0,
  );
  if (!blitzShipped.ok) return blitzShipped;
  return ok({
    firedBeatIds: firedBeatIds.value,
    layoffsOccurred: layoffsOccurred.value,
    layoffBlitzTicketsShipped: blitzShipped.value,
  });
}

type TutorialIntroSlice = Pick<TutorialState, "introCompleted" | "dismissedStepIds">;

function validateTutorialIntro(
  raw: Record<string, unknown>,
  defaults: TutorialState,
): Result<TutorialIntroSlice, SaveParseError> {
  const intro = readBool(raw, "introCompleted", defaults.introCompleted, "tutorial.introCompleted");
  if (!intro.ok) return intro;
  const steps = readStrArray(
    raw,
    "dismissedStepIds",
    defaults.dismissedStepIds,
    "tutorial.dismissedStepIds",
  );
  if (!steps.ok) return steps;
  return ok({ introCompleted: intro.value, dismissedStepIds: steps.value });
}

/** Validates TutorialState. */
export function validateTutorial(
  raw: Record<string, unknown> | undefined,
  defaults: TutorialState,
): Result<TutorialState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const dismissedTips = readStrArray(
    raw,
    "dismissedTips",
    defaults.dismissedTips,
    "tutorial.dismissedTips",
  );
  if (!dismissedTips.ok) return dismissedTips;
  const ghostSwipeShown = readBool(
    raw,
    "ghostSwipeShown",
    defaults.ghostSwipeShown,
    "tutorial.ghostSwipeShown",
  );
  if (!ghostSwipeShown.ok) return ghostSwipeShown;
  const firstIncidentScripted = readBool(
    raw,
    "firstIncidentScripted",
    defaults.firstIncidentScripted,
    "tutorial.firstIncidentScripted",
  );
  if (!firstIncidentScripted.ok) return firstIncidentScripted;
  const intro = validateTutorialIntro(raw, defaults);
  if (!intro.ok) return intro;
  return ok({
    dismissedTips: dismissedTips.value,
    ghostSwipeShown: ghostSwipeShown.value,
    firstIncidentScripted: firstIncidentScripted.value,
    ...intro.value,
  });
}

/** Validates SettingsState. */
export function validateSettings(
  raw: Record<string, unknown> | undefined,
  defaults: SettingsState,
): Result<SettingsState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const easyMode = readBool(raw, "easyMode", defaults.easyMode, "settings.easyMode");
  if (!easyMode.ok) return easyMode;
  return ok({ easyMode: easyMode.value });
}
