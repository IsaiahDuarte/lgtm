import { ok } from "../assert";
import type { Result } from "../assert";
import type {
  EditorState,
  EventsState,
  PipelineState,
  ProdState,
  SettingsState,
  StoryState,
  TutorialState,
} from "../state";
import { hunkCount, ratio, seconds } from "../units";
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
import { validateActivePrBlock, validateEditorHunk, validateHunkBug } from "./validate-entities";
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

type PendingPrSlice = Pick<
  EditorState,
  "pendingPrBugs" | "pendingPrCommitHashes" | "pendingPrBlocks"
>;

function validatePendingPrSlice(
  raw: Record<string, unknown>,
  defaults: EditorState,
): Result<PendingPrSlice, SaveParseError> {
  const pendingPrBugs =
    raw["pendingPrBugs"] === undefined
      ? ok(defaults.pendingPrBugs)
      : validateArray(raw["pendingPrBugs"], "editor.pendingPrBugs", validateHunkBug);
  if (!pendingPrBugs.ok) return pendingPrBugs;
  const pendingPrCommitHashes = readStrArray(
    raw,
    "pendingPrCommitHashes",
    defaults.pendingPrCommitHashes,
    "editor.pendingPrCommitHashes",
  );
  if (!pendingPrCommitHashes.ok) return pendingPrCommitHashes;
  const pendingPrBlocks =
    raw["pendingPrBlocks"] === undefined
      ? ok(defaults.pendingPrBlocks)
      : validateArray(raw["pendingPrBlocks"], "editor.pendingPrBlocks", validateActivePrBlock);
  if (!pendingPrBlocks.ok) return pendingPrBlocks;
  return ok({
    pendingPrBugs: pendingPrBugs.value,
    pendingPrCommitHashes: pendingPrCommitHashes.value,
    pendingPrBlocks: pendingPrBlocks.value,
  });
}

/** Validates EditorState. */
export function validateEditor(
  raw: Record<string, unknown> | undefined,
  defaults: EditorState,
): Result<EditorState, SaveParseError> {
  if (raw === undefined) return ok(defaults);
  const hunks =
    raw["hunks"] === undefined
      ? ok(defaults.hunks)
      : validateArray(raw["hunks"], "editor.hunks", validateEditorHunk);
  if (!hunks.ok) return hunks;
  const accepted = readClampedInt(
    raw,
    "hunksAcceptedSinceLastCommit",
    defaults.hunksAcceptedSinceLastCommit,
    "editor.hunksAcceptedSinceLastCommit",
    0,
  );
  if (!accepted.ok) return accepted;
  const commits = readClampedInt(
    raw,
    "commitsSinceLastPr",
    defaults.commitsSinceLastPr,
    "editor.commitsSinceLastPr",
    0,
  );
  if (!commits.ok) return commits;
  const pending = validatePendingPrSlice(raw, defaults);
  if (!pending.ok) return pending;
  return ok({
    hunks: hunks.value,
    hunksAcceptedSinceLastCommit: hunkCount(accepted.value),
    commitsSinceLastPr: commits.value,
    ...pending.value,
  });
}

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

type EventScheduleSlice = Pick<EventsState, "nextGoldenPromptAtSec" | "lastIncidentAtSec">;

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
  return ok({
    nextGoldenPromptAtSec: seconds(nextGolden.value),
    lastIncidentAtSec: lastIncident.value === null ? null : seconds(lastIncident.value),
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
  return ok({ firedBeatIds: firedBeatIds.value, layoffsOccurred: layoffsOccurred.value });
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
