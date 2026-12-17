import { assertNever } from "../assert";
import type { V1SquawkTrigger } from "../content/catalog";

type TriggerMatchMode = "unqualified" | "act1_qualified" | "act23_qualified";

/** Exhaustive compile-time map classifying every V1 Squawk trigger kind. */
const TRIGGER_MATCH_MODE: Readonly<Record<V1SquawkTrigger["kind"], TriggerMatchMode>> = {
  game_start: "unqualified",
  first_ship: "unqualified",
  first_bug_caught: "unqualified",
  first_pr_bounced: "unqualified",
  deploy_clean: "unqualified",
  rate_limited: "unqualified",
  flow_activated: "unqualified",
  golden_prompt_dm: "unqualified",
  perf_review_act1: "unqualified",
  ambient_banter: "unqualified",
  ai_first_initiative: "unqualified",
  layoffs_event: "unqualified",
  oncall_3am: "unqualified",
  priya_quits: "unqualified",
  job_hop_offer: "unqualified",
  theo_vibe_coding: "unqualified",
  yolo_enabled: "unqualified",
  rm_rf_event: "unqualified",
  friday_deploy: "unqualified",
  model_outage: "unqualified",
  merge_conflict: "unqualified",
  the_pr_opened: "unqualified",
  v2_hook: "unqualified",
  model_drop: "act1_qualified",
  incident_start: "act1_qualified",
  incident_resolved: "act1_qualified",
  milestone: "act1_qualified",
  deploy_buggy: "act1_qualified",
  dm_decision: "act1_qualified",
  challenge_completed: "act1_qualified",
  challenge_failed: "act1_qualified",
  act_start: "act23_qualified",
  job_hop_accepted: "act23_qualified",
  boss_start: "act23_qualified",
  boss_victory: "act23_qualified",
  ending_beat: "act23_qualified",
  offline_catchup: "act23_qualified",
};

function matchesChallengeTrigger(line: V1SquawkTrigger, query: V1SquawkTrigger): boolean {
  if (query.kind === "challenge_completed") {
    return (
      line.kind === "challenge_completed" &&
      line.challengeKind !== undefined &&
      line.challengeKind === query.challengeKind
    );
  }
  return (
    query.kind === "challenge_failed" &&
    line.kind === "challenge_failed" &&
    line.challengeKind !== undefined &&
    line.challengeKind === query.challengeKind
  );
}

function matchesAct1Qualified(line: V1SquawkTrigger, query: V1SquawkTrigger): boolean {
  if (query.kind === "model_drop") {
    return line.kind === "model_drop" && line.modelId === query.modelId;
  }
  if (query.kind === "incident_start") {
    return (
      line.kind === "incident_start" &&
      line.scripted === query.scripted &&
      line.bugType !== undefined &&
      line.bugType === query.bugType
    );
  }
  if (query.kind === "incident_resolved") {
    return line.kind === "incident_resolved" && line.tier !== undefined && line.tier === query.tier;
  }
  if (query.kind === "milestone") {
    return (
      line.kind === "milestone" &&
      line.milestoneId !== undefined &&
      line.milestoneId === query.milestoneId
    );
  }
  if (query.kind === "deploy_buggy") {
    return (
      line.kind === "deploy_buggy" && line.bugType !== undefined && line.bugType === query.bugType
    );
  }
  if (query.kind === "challenge_completed" || query.kind === "challenge_failed") {
    return matchesChallengeTrigger(line, query);
  }
  return (
    query.kind === "dm_decision" &&
    line.kind === "dm_decision" &&
    line.decisionKind === query.decisionKind
  );
}

function matchesAct23Qualified(line: V1SquawkTrigger, query: V1SquawkTrigger): boolean {
  if (query.kind === "act_start") {
    return line.kind === "act_start" && line.act === query.act;
  }
  if (query.kind === "job_hop_accepted") {
    return (
      line.kind === "job_hop_accepted" && line.perkId !== undefined && line.perkId === query.perkId
    );
  }
  if (query.kind === "boss_start") {
    return line.kind === "boss_start" && line.bossId === query.bossId;
  }
  if (query.kind === "boss_victory") {
    return line.kind === "boss_victory" && line.bossId === query.bossId;
  }
  if (query.kind === "ending_beat") {
    return line.kind === "ending_beat" && line.endingId === query.endingId;
  }
  return (
    query.kind === "offline_catchup" &&
    line.kind === "offline_catchup" &&
    line.variant === query.variant
  );
}

/** Returns true when a dialogue line's trigger matches a queried trigger including optional qualifiers. */
export function matchesTriggerExact(lineTrigger: V1SquawkTrigger, query: V1SquawkTrigger): boolean {
  if (lineTrigger.kind !== query.kind) return false;
  const mode = TRIGGER_MATCH_MODE[query.kind];
  switch (mode) {
    case "unqualified":
      return true;
    case "act1_qualified":
      return matchesAct1Qualified(lineTrigger, query);
    case "act23_qualified":
      return matchesAct23Qualified(lineTrigger, query);
    default:
      return assertNever(mode);
  }
}

/** Returns true when a generic dialogue line (without optional qualifier) matches a qualified query. */
export function matchesTriggerFallback(
  lineTrigger: V1SquawkTrigger,
  query: V1SquawkTrigger,
): boolean {
  if (lineTrigger.kind !== query.kind) return false;
  if (query.kind === "incident_start") {
    return (
      lineTrigger.kind === "incident_start" &&
      lineTrigger.scripted === query.scripted &&
      lineTrigger.bugType === undefined
    );
  }
  if (query.kind === "incident_resolved") {
    return lineTrigger.kind === "incident_resolved" && lineTrigger.tier === undefined;
  }
  if (query.kind === "milestone") {
    return lineTrigger.kind === "milestone" && lineTrigger.milestoneId === undefined;
  }
  if (query.kind === "deploy_buggy") {
    return lineTrigger.kind === "deploy_buggy" && lineTrigger.bugType === undefined;
  }
  if (query.kind === "job_hop_accepted") {
    return lineTrigger.kind === "job_hop_accepted" && lineTrigger.perkId === undefined;
  }
  if (query.kind === "challenge_completed") {
    return lineTrigger.kind === "challenge_completed" && lineTrigger.challengeKind === undefined;
  }
  if (query.kind === "challenge_failed") {
    return lineTrigger.kind === "challenge_failed" && lineTrigger.challengeKind === undefined;
  }
  return false;
}
