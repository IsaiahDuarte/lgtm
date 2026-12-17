import { assertNever } from "../assert";
import type { SquawkTrigger } from "../content/schemas";

function matchesQualifiedTrigger(lineTrigger: SquawkTrigger, query: SquawkTrigger): boolean {
  if (query.kind === "model_drop") {
    return lineTrigger.kind === "model_drop" && lineTrigger.modelId === query.modelId;
  }
  if (query.kind === "incident_start") {
    return (
      lineTrigger.kind === "incident_start" &&
      lineTrigger.scripted === query.scripted &&
      lineTrigger.bugType !== undefined &&
      lineTrigger.bugType === query.bugType
    );
  }
  if (query.kind === "incident_resolved") {
    return (
      lineTrigger.kind === "incident_resolved" &&
      lineTrigger.tier !== undefined &&
      lineTrigger.tier === query.tier
    );
  }
  if (query.kind === "milestone") {
    return (
      lineTrigger.kind === "milestone" &&
      lineTrigger.milestoneId !== undefined &&
      lineTrigger.milestoneId === query.milestoneId
    );
  }
  if (query.kind === "deploy_buggy") {
    return (
      lineTrigger.kind === "deploy_buggy" &&
      lineTrigger.bugType !== undefined &&
      lineTrigger.bugType === query.bugType
    );
  }
  return (
    query.kind === "dm_decision" &&
    lineTrigger.kind === "dm_decision" &&
    lineTrigger.decisionKind === query.decisionKind
  );
}

/** Returns true when a dialogue line's trigger matches a queried trigger including optional qualifiers. */
export function matchesTriggerExact(lineTrigger: SquawkTrigger, query: SquawkTrigger): boolean {
  if (lineTrigger.kind !== query.kind) return false;
  switch (query.kind) {
    case "model_drop":
    case "incident_start":
    case "incident_resolved":
    case "milestone":
    case "deploy_buggy":
    case "dm_decision":
      return matchesQualifiedTrigger(lineTrigger, query);
    case "game_start":
    case "first_ship":
    case "first_bug_caught":
    case "first_pr_bounced":
    case "deploy_clean":
    case "rate_limited":
    case "flow_activated":
    case "golden_prompt_dm":
    case "perf_review_act1":
    case "ambient_banter":
      return true;
    default:
      return assertNever(query);
  }
}

/** Returns true when a generic dialogue line (without optional qualifier) matches a qualified query. */
export function matchesTriggerFallback(lineTrigger: SquawkTrigger, query: SquawkTrigger): boolean {
  if (lineTrigger.kind !== query.kind) return false;
  switch (query.kind) {
    case "incident_start":
      return (
        lineTrigger.kind === "incident_start" &&
        lineTrigger.scripted === query.scripted &&
        lineTrigger.bugType === undefined
      );
    case "incident_resolved":
      return lineTrigger.kind === "incident_resolved" && lineTrigger.tier === undefined;
    case "milestone":
      return lineTrigger.kind === "milestone" && lineTrigger.milestoneId === undefined;
    case "deploy_buggy":
      return lineTrigger.kind === "deploy_buggy" && lineTrigger.bugType === undefined;
    case "model_drop":
    case "dm_decision":
    case "game_start":
    case "first_ship":
    case "first_bug_caught":
    case "first_pr_bounced":
    case "deploy_clean":
    case "rate_limited":
    case "flow_activated":
    case "golden_prompt_dm":
    case "perf_review_act1":
    case "ambient_banter":
      return false;
    default:
      return assertNever(query);
  }
}
