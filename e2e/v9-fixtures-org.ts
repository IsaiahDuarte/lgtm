/**
 * Era 3 Org Map & Endless Mode GameState fixtures for V9 E2E verification and visual review.
 */
import type { EscalationItem, GameState, RoleSeatState } from "../src/core/state";
import { createDefaultEra3Seats } from "../src/core/state-v9";
import { arr, dollars, seconds, tokens, users } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { withRichSquawk, withTipsDismissed } from "./v2-helpers";

const ERA3_MODELS = [
  "tab-complete",
  "quill-chat",
  "quill-agent",
  "quill-heavy",
  "quill-swarm",
] as const;

const ERA3_ROUTING = {
  boilerplate: "ship_it",
  feature: "fan_out",
  risky: "gatekeeper",
  migration: "two_key",
} as const;

function makeEra3Seats(primaryCoder: RoleSeatState["tier"]): readonly RoleSeatState[] {
  const tiers: readonly RoleSeatState["tier"][] = [
    primaryCoder,
    "heavy",
    "heavy",
    "workhorse",
    "fast",
    "fast",
    "workhorse",
    "heavy",
  ];
  return createDefaultEra3Seats(primaryCoder, "heavy").map((seat, idx) => ({
    ...seat,
    tier: tiers[idx] ?? seat.tier,
    enabled: true,
  }));
}

function makeEscalations(ticketId: string): readonly EscalationItem[] {
  return [
    {
      id: "esc-v9-1",
      reason: "gatekeeper_risky",
      ticketId,
      hunkId: "hk-org-1",
      filePath: "src/payments/billing.ts",
      agentTier: "heavy",
      confidencePct: 72,
      suspectedBugType: "hardcoded_secret",
      summary: "hardcoded secret in billing.ts",
      createdAtSec: seconds(410),
      playbook: "gatekeeper",
    },
    {
      id: "esc-v9-2",
      reason: "reviewer_disagreement",
      ticketId,
      hunkId: "hk-org-2",
      filePath: "src/db/migration.ts",
      agentTier: "flagship",
      confidencePct: 58,
      suspectedBugType: null,
      summary: "two reviewers split on lock timeout",
      createdAtSec: seconds(415),
      playbook: "two_key",
    },
  ];
}

function makeEndlessState(
  base: GameState["v9"]["endless"],
  squad1Seats: readonly RoleSeatState[],
  squad2Seats: readonly RoleSeatState[],
  includePostmortem: boolean,
): GameState["v9"]["endless"] {
  const postmortemDraft = includePostmortem
    ? {
        id: "pm-draft-v9-1",
        incidentId: "inc-v9-1",
        options: ["pm_two_key_fasttrack", "pm_auto_lint_rule", "pm_reviewer_bootcamp"],
        createdAtSec: seconds(420),
      }
    : null;
  return {
    ...base,
    activeSquadIndex: 0,
    squads: [
      { id: "squad-alpha", name: "Squad Alpha", seats: squad1Seats, routing: ERA3_ROUTING },
      { id: "squad-beta", name: "Squad Beta", seats: squad2Seats, routing: ERA3_ROUTING },
    ],
    okr: {
      quarterIndex: 3,
      okrId: "okr_ship_frenzy",
      title: "Ship Frenzy",
      mutatorId: "okr_ship_frenzy",
      remainingSec: seconds(114),
      durationSec: seconds(180),
      progress: 7,
      target: 12,
      streak: 2,
      completedQuarters: 2,
      failedIncidentsInQuarter: 0,
    },
    postmortemDraft,
  };
}

function makeEndlessEnding(): NonNullable<GameState["ending"]> {
  return {
    chosenEndingId: "ending_review_true",
    unlockedEndingIds: ["ending_review_true"],
    endlessUnlocked: true,
    endlessActive: true,
    reachedAtSec: seconds(360),
  };
}

function makeOrgV9Slice(
  act3: GameState,
  ticketId: string,
  includePostmortem: boolean,
): GameState["v9"] {
  const squad1 = makeEra3Seats("workhorse");
  const squad2 = makeEra3Seats("flagship");
  return {
    ...act3.v9,
    org: {
      ...act3.v9.org,
      seats: squad1,
      routing: ERA3_ROUTING,
      escalations: makeEscalations(ticketId),
      fineTuneLevel: 2,
    },
    endless: makeEndlessState(act3.v9.endless, squad1, squad2, includePostmortem),
  };
}

/** Era 3 / Endless Org Map state with 8 role seats, 2 squads, OKR pill, Playbooks, and Escalations. */
export function buildEra3OrgV9State(
  options: { readonly includePostmortem?: boolean } = {},
): GameState {
  const act3 = withTipsDismissed(withRichSquawk(createDevActState(2026, 3)));
  const ticketId = act3.sprint.activeTicketId ?? "t3-01-multi-region";
  const allModels = [...new Set([...act3.model.unlockedModelIds, ...ERA3_MODELS])];
  return {
    ...act3,
    swarmLaneCount: 8,
    currencies: {
      ...act3.currencies,
      dollars: dollars(185_000),
      tokens: tokens(act3.currencies.tokenCap),
    },
    product: {
      ...act3.product,
      users: users(148_000),
      arr: arr(1_240_000),
      dollarsPerSec: dollars(340),
    },
    model: {
      ...act3.model,
      activeModelId: "quill-swarm",
      availableModelIds: allModels,
      unlockedModelIds: allModels,
    },
    upgrades: {
      ...act3.upgrades,
      tools: { ...act3.upgrades.tools, squad_unlock: 1, extra_org_seat: 3, fine_tune_reviewer: 2 },
      skills: { ...act3.upgrades.skills, swarm_lanes: 6 },
    },
    ending: makeEndlessEnding(),
    v9: makeOrgV9Slice(act3, ticketId, options.includePostmortem === true),
  };
}
