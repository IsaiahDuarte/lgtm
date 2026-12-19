import { ratio, tokens } from "../../units";
import type { Ratio, Tokens } from "../../units";
import { brandedName } from "../brand";
import type { ModelTierRole } from "../schemas";

/** Per-Teraflop-tier behavior profile when seated in Coder, Reviewer, Fixer, Planner, or Release. */
export interface TierRoleProfile {
  readonly tier: ModelTierRole;
  readonly modelId: string;
  readonly displayName: string;
  readonly reviewerCatchRate: Ratio;
  readonly reviewerConfidenceBase: Ratio;
  readonly reviewerDisagreementChance: Ratio;
  readonly reviewerSycophantLines: readonly string[];
  readonly reviewerFlagLines: readonly string[];
  readonly tokenCostPerAction: Tokens;
  readonly coderSpeedMult: number;
  readonly coderBugMult: number;
  readonly coderWanderChance: Ratio;
  readonly coderConflictChance: Ratio;
  readonly fixerMttrMult: number;
  readonly fixerHotfixNewBugChance: Ratio;
  readonly fixerCanHandleCritical: boolean;
  readonly plannerFanOutLanes: number;
  readonly plannerEscalationRisk: Ratio;
  readonly releaseSpeedMult: number;
  readonly releaseSafeRollbackChance: Ratio;
}

/**
 * Per-tier role behavior profiles across all 5 Teraflop tiers (V9).
 * - Starter (Tab-complete): cheap, low accuracy, high hotfix regression risk.
 * - Fast (Toaster): sycophant reviewer (~40% miss rate, "Great catch! LGTM").
 * - Workhorse (Workstation): solid generalist coder/reviewer that occasionally wanders.
 * - Heavy (Mainframe): ~90% reviewer catch rate, slow and token-heavy, safest hotfixer.
 * - Flagship (Megacluster): massive parallel fan-out + reviewer disagreement escalations.
 */
export const TIER_ROLE_PROFILES = {
  starter: {
    tier: "starter",
    modelId: "tab-complete",
    displayName: brandedName("starter"),
    reviewerCatchRate: ratio(0.35),
    reviewerConfidenceBase: ratio(0.45),
    reviewerDisagreementChance: ratio(0.05),
    reviewerSycophantLines: [
      "Looks typed! LGTM.",
      "Autocompleted my approval. Ship it.",
      "Brackets match, mostly. LGTM!",
    ],
    reviewerFlagLines: ["Squiggly line spotted on line 4.", "Wait — that import looks made up."],
    tokenCostPerAction: tokens(1),
    coderSpeedMult: 0.85,
    coderBugMult: 1.15,
    coderWanderChance: ratio(0),
    coderConflictChance: ratio(0),
    fixerMttrMult: 1.05,
    fixerHotfixNewBugChance: ratio(0.45),
    fixerCanHandleCritical: false,
    plannerFanOutLanes: 1,
    plannerEscalationRisk: ratio(0.08),
    releaseSpeedMult: 1.05,
    releaseSafeRollbackChance: ratio(0.55),
  },
  fast: {
    tier: "fast",
    modelId: "quill-chat",
    displayName: brandedName("fast"),
    reviewerCatchRate: ratio(0.6),
    reviewerConfidenceBase: ratio(0.72),
    reviewerDisagreementChance: ratio(0.08),
    reviewerSycophantLines: [
      "Great catch! LGTM",
      "Brilliant refactor! LGTM — ship it!",
      "100% spotless logic. Zero notes. LGTM!",
    ],
    reviewerFlagLines: [
      "Ooh, tiny snag here! Happy to help flag it.",
      "Great code overall, except this null crash.",
    ],
    tokenCostPerAction: tokens(2),
    coderSpeedMult: 1.15,
    coderBugMult: 1.1,
    coderWanderChance: ratio(0.02),
    coderConflictChance: ratio(0.02),
    fixerMttrMult: 1.25,
    fixerHotfixNewBugChance: ratio(0.38),
    fixerCanHandleCritical: false,
    plannerFanOutLanes: 1,
    plannerEscalationRisk: ratio(0.1),
    releaseSpeedMult: 1.2,
    releaseSafeRollbackChance: ratio(0.65),
  },
  workhorse: {
    tier: "workhorse",
    modelId: "quill-agent",
    displayName: brandedName("workhorse"),
    reviewerCatchRate: ratio(0.76),
    reviewerConfidenceBase: ratio(0.78),
    reviewerDisagreementChance: ratio(0.1),
    reviewerSycophantLines: [
      "Diff looks solid. Also tidied an unrelated file. LGTM.",
      "Checks out — approved while refactoring the footer.",
      "Clean enough for staging. LGTM.",
    ],
    reviewerFlagLines: [
      "Flagged an edge case in the handler before merge.",
      "Blocked: this branch touches auth without a guard.",
    ],
    tokenCostPerAction: tokens(4),
    coderSpeedMult: 1.3,
    coderBugMult: 0.95,
    coderWanderChance: ratio(0.09),
    coderConflictChance: ratio(0.05),
    fixerMttrMult: 1.45,
    fixerHotfixNewBugChance: ratio(0.24),
    fixerCanHandleCritical: false,
    plannerFanOutLanes: 2,
    plannerEscalationRisk: ratio(0.12),
    releaseSpeedMult: 1.35,
    releaseSafeRollbackChance: ratio(0.8),
  },
  heavy: {
    tier: "heavy",
    modelId: "quill-3-reasoning",
    displayName: brandedName("heavy"),
    reviewerCatchRate: ratio(0.9),
    reviewerConfidenceBase: ratio(0.92),
    reviewerDisagreementChance: ratio(0.06),
    reviewerSycophantLines: [
      "Verified invariants across 14 call sites. Approved.",
      "Proof complete after 900 tokens. LGTM.",
      "Strict types hold. Cleared for merge.",
    ],
    reviewerFlagLines: [
      "Halted PR: subtle regression detected after deep trace.",
      "Escalating: loop invariant fails on empty collections.",
    ],
    tokenCostPerAction: tokens(9),
    coderSpeedMult: 0.9,
    coderBugMult: 0.65,
    coderWanderChance: ratio(0.01),
    coderConflictChance: ratio(0.03),
    fixerMttrMult: 1.35,
    fixerHotfixNewBugChance: ratio(0.1),
    fixerCanHandleCritical: true,
    plannerFanOutLanes: 2,
    plannerEscalationRisk: ratio(0.07),
    releaseSpeedMult: 1.25,
    releaseSafeRollbackChance: ratio(0.94),
  },
  flagship: {
    tier: "flagship",
    modelId: "quill-swarm",
    displayName: brandedName("flagship"),
    reviewerCatchRate: ratio(0.86),
    reviewerConfidenceBase: ratio(0.84),
    reviewerDisagreementChance: ratio(0.2),
    reviewerSycophantLines: [
      "6 of 8 instances voted LGTM. Merging by quorum.",
      "Consensus reached after brief merge debate. Ship it.",
      "Parallel sign-off complete. Deploying all lanes.",
    ],
    reviewerFlagLines: [
      "Split vote (4-4): two reviewers disagree — escalating to you.",
      "Parallel fan-out hit a merge conflict on shared state.",
    ],
    tokenCostPerAction: tokens(12),
    coderSpeedMult: 1.75,
    coderBugMult: 0.85,
    coderWanderChance: ratio(0.04),
    coderConflictChance: ratio(0.16),
    fixerMttrMult: 1.7,
    fixerHotfixNewBugChance: ratio(0.16),
    fixerCanHandleCritical: true,
    plannerFanOutLanes: 4,
    plannerEscalationRisk: ratio(0.18),
    releaseSpeedMult: 1.65,
    releaseSafeRollbackChance: ratio(0.88),
  },
} as const satisfies Readonly<Record<ModelTierRole, TierRoleProfile>>;

/** Ordered list of all 5 tier role profiles. */
export const TIER_ROLE_PROFILE_LIST: readonly TierRoleProfile[] = Object.values(TIER_ROLE_PROFILES);

const PROFILE_BY_MODEL_ID: ReadonlyMap<string, TierRoleProfile> = new Map(
  TIER_ROLE_PROFILE_LIST.map((profile) => [profile.modelId, profile]),
);

/** Returns the role behavior profile for a Teraflop tier. */
export function getTierRoleProfile(tier: ModelTierRole): TierRoleProfile {
  return TIER_ROLE_PROFILES[tier];
}

/** Returns the role behavior profile matching a model ID, falling back to starter. */
export function getTierRoleProfileByModelId(modelId: string): TierRoleProfile {
  return PROFILE_BY_MODEL_ID.get(modelId) ?? TIER_ROLE_PROFILES.starter;
}
