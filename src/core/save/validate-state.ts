import { ok } from "../assert";
import type { Result } from "../assert";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { xp } from "../units";
import { corrupt, isPlainObject, readClampedInt, readSection, validateArray } from "./guard-utils";
import type { SaveParseError } from "./guard-utils";
import { validateQueuedReviewItem } from "./validate-entities";
import { validateJobHopOffer } from "./validate-events";
import { validateFlow, validateSprint, validateStats, validateUpgrades } from "./validate-progress";
import {
  validateClock,
  validateCurrencies,
  validateModel,
  validatePrestige,
  validateProduct,
  validateRngState,
} from "./validate-sections";
import { validateSquawkState } from "./validate-squawk";
import { validateV1ExtrasSlice } from "./validate-v1-extras";
import { validateV6Section } from "./validate-v6";
import { validateV9Section } from "./validate-v9";
import {
  validateEditor,
  validateEvents,
  validatePipeline,
  validateProd,
  validateSettings,
  validateStory,
  validateTutorial,
} from "./validate-world";

function validateSectionWith<T>(
  root: Record<string, unknown>,
  key: string,
  defaults: T,
  validator: (section: Record<string, unknown> | undefined, d: T) => Result<T, SaveParseError>,
): Result<T, SaveParseError> {
  const section = readSection(root, key);
  if (!section.ok) return section;
  return validator(section.value, defaults);
}

type CoreSimSlice = Pick<
  GameState,
  "clock" | "currencies" | "product" | "prestige" | "model" | "sprint" | "editor" | "reviewQueue"
>;

function validateCoreSimSlice(
  raw: Record<string, unknown>,
  defaults: GameState,
): Result<CoreSimSlice, SaveParseError> {
  const clock = validateSectionWith(raw, "clock", defaults.clock, validateClock);
  if (!clock.ok) return clock;
  const currencies = validateSectionWith(
    raw,
    "currencies",
    defaults.currencies,
    validateCurrencies,
  );
  if (!currencies.ok) return currencies;
  const product = validateSectionWith(raw, "product", defaults.product, validateProduct);
  if (!product.ok) return product;
  const prestige = validateSectionWith(raw, "prestige", defaults.prestige, validatePrestige);
  if (!prestige.ok) return prestige;
  const model = validateSectionWith(raw, "model", defaults.model, validateModel);
  if (!model.ok) return model;
  const sprint = validateSectionWith(raw, "sprint", defaults.sprint, validateSprint);
  if (!sprint.ok) return sprint;
  const editor = validateSectionWith(raw, "editor", defaults.editor, validateEditor);
  if (!editor.ok) return editor;
  const reviewQueue =
    raw["reviewQueue"] === undefined
      ? ok(defaults.reviewQueue)
      : validateArray(raw["reviewQueue"], "reviewQueue", validateQueuedReviewItem);
  if (!reviewQueue.ok) return reviewQueue;
  return ok({
    clock: clock.value,
    currencies: currencies.value,
    product: product.value,
    prestige: prestige.value,
    model: model.value,
    sprint: sprint.value,
    editor: editor.value,
    reviewQueue: reviewQueue.value,
  });
}

type OpsSlice = Pick<GameState, "pipeline" | "prod" | "events" | "flow" | "upgrades">;

function validateOpsSlice(
  raw: Record<string, unknown>,
  defaults: GameState,
): Result<OpsSlice, SaveParseError> {
  const pipeline = validateSectionWith(raw, "pipeline", defaults.pipeline, validatePipeline);
  if (!pipeline.ok) return pipeline;
  const prod = validateSectionWith(raw, "prod", defaults.prod, validateProd);
  if (!prod.ok) return prod;
  const events = validateSectionWith(raw, "events", defaults.events, validateEvents);
  if (!events.ok) return events;
  const flow = validateSectionWith(raw, "flow", defaults.flow, validateFlow);
  if (!flow.ok) return flow;
  const upgrades = validateSectionWith(raw, "upgrades", defaults.upgrades, validateUpgrades);
  if (!upgrades.ok) return upgrades;
  return ok({
    pipeline: pipeline.value,
    prod: prod.value,
    events: events.value,
    flow: flow.value,
    upgrades: upgrades.value,
  });
}

type MetaSlice = Pick<
  GameState,
  "squawk" | "story" | "jobHopOffer" | "tutorial" | "settings" | "stats"
>;

function validateMetaSlice(
  raw: Record<string, unknown>,
  defaults: GameState,
): Result<MetaSlice, SaveParseError> {
  const squawk = validateSectionWith(raw, "squawk", defaults.squawk, validateSquawkState);
  if (!squawk.ok) return squawk;
  const story = validateSectionWith(raw, "story", defaults.story, validateStory);
  if (!story.ok) return story;
  const jobHopOffer =
    raw["jobHopOffer"] === undefined
      ? ok(defaults.jobHopOffer)
      : validateJobHopOffer(raw["jobHopOffer"], "jobHopOffer");
  if (!jobHopOffer.ok) return jobHopOffer;
  const tutorial = validateSectionWith(raw, "tutorial", defaults.tutorial, validateTutorial);
  if (!tutorial.ok) return tutorial;
  const settings = validateSectionWith(raw, "settings", defaults.settings, validateSettings);
  if (!settings.ok) return settings;
  const stats = validateSectionWith(raw, "stats", defaults.stats, validateStats);
  if (!stats.ok) return stats;
  return ok({
    squawk: squawk.value,
    story: story.value,
    jobHopOffer: jobHopOffer.value,
    tutorial: tutorial.value,
    settings: settings.value,
    stats: stats.value,
  });
}

/** Validates and clamps an untrusted state payload, merging missing fields from createInitialState. */
export function validateGameState(rawState: unknown): Result<GameState, SaveParseError> {
  if (!isPlainObject(rawState)) return corrupt("Save state must be a plain object");
  const rng = validateRngState(rawState["rng"]);
  if (!rng.ok) return rng;

  const defaults = createInitialState(rng.value.seed);
  const nextEntitySeq = readClampedInt(
    rawState,
    "nextEntitySeq",
    defaults.nextEntitySeq,
    "nextEntitySeq",
    1,
  );
  if (!nextEntitySeq.ok) return nextEntitySeq;

  const sim = validateCoreSimSlice(rawState, defaults);
  if (!sim.ok) return sim;
  const ops = validateOpsSlice(rawState, defaults);
  if (!ops.ok) return ops;
  const meta = validateMetaSlice(rawState, defaults);
  if (!meta.ok) return meta;
  const extras = validateV1ExtrasSlice(rawState, defaults);
  if (!extras.ok) return extras;
  const v6 = validateV6Section(rawState["v6"], defaults.v6);
  const v9 = validateV9Section(rawState["v9"], defaults.v9);

  const backfilledStats = {
    ...meta.value.stats,
    lifetimeXp: xp(Math.max(meta.value.stats.lifetimeXp, sim.value.currencies.xp)),
  };

  return ok({
    rng: rng.value,
    nextEntitySeq: nextEntitySeq.value,
    ...sim.value,
    ...ops.value,
    ...meta.value,
    stats: backfilledStats,
    ...extras.value,
    v6,
    v9,
  });
}
