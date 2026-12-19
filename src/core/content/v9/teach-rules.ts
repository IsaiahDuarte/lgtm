import type { BugType } from "../../domain-types";
import { xp } from "../../units";
import type { Xp } from "../../units";
import { BUG_TYPES } from "../bugs";
import type { BugCategory } from "../schemas";

/** Teach-the-Bot catch-to-lint rule definition tied 1:1 to a BugType (V9). */
export interface TeachRuleDef {
  readonly id: string;
  readonly bugType: BugType;
  readonly category: BugCategory;
  readonly threshold: 3 | 5;
  readonly ruleName: string;
  readonly badgeLabel: string;
  readonly autoFixXp: Xp;
  readonly priyaOfferText: string;
  readonly priyaAcceptedText: string;
  readonly autoFixToastText: string;
}

/** Unlockable Priya trust milestone rewarded for clean PRs and taught rules (V9). */
export interface PriyaTrustMilestoneDef {
  readonly id: string;
  readonly minTrust: number;
  readonly title: string;
  readonly unlockKey: "faster_review" | "skip_boilerplate" | "mentorship_xp" | "principal_stamp";
  readonly priyaMessage: string;
}

/** Canonical Teach-the-Bot rules across all 10 bug types (3 mechanical / 5 semantic catches). */
export const TEACH_RULES = {
  hallucinated_import: {
    id: BUG_TYPES.hallucinated_import.teachRuleId,
    bugType: "hallucinated_import",
    category: BUG_TYPES.hallucinated_import.category,
    threshold: BUG_TYPES.hallucinated_import.teachThreshold,
    ruleName: "no-phantom-imports",
    badgeLabel: "lint: imports",
    autoFixXp: xp(5),
    priyaOfferText:
      "You've caught 3 made-up imports now. Want me to wire `no-phantom-imports` into the pre-commit hook?",
    priyaAcceptedText: "Done. Phantom packages get stripped before they ever hit your screen.",
    autoFixToastText: "Auto-fixed phantom import",
  },
  null_check: {
    id: BUG_TYPES.null_check.teachRuleId,
    bugType: "null_check",
    category: BUG_TYPES.null_check.category,
    threshold: BUG_TYPES.null_check.teachThreshold,
    ruleName: "strict-null-guard",
    badgeLabel: "lint: null",
    autoFixXp: xp(5),
    priyaOfferText:
      "Three nullable derefs caught by hand. Should we codify `strict-null-guard` so the bot fixes them for you?",
    priyaAcceptedText: "Rule merged. Null guards are automatic from here on out.",
    autoFixToastText: "Auto-guarded nullable access",
  },
  missing_await: {
    id: BUG_TYPES.missing_await.teachRuleId,
    bugType: "missing_await",
    category: BUG_TYPES.missing_await.category,
    threshold: BUG_TYPES.missing_await.teachThreshold,
    ruleName: "no-floating-promises",
    badgeLabel: "lint: await",
    autoFixXp: xp(5),
    priyaOfferText:
      "That's 3 floating promises you caught. Add `no-floating-promises` to the lint pipeline?",
    priyaAcceptedText: "Added. Unawaited async calls now self-heal before review.",
    autoFixToastText: "Auto-awaited floating promise",
  },
  type_escape: {
    id: BUG_TYPES.type_escape.teachRuleId,
    bugType: "type_escape",
    category: BUG_TYPES.type_escape.category,
    threshold: BUG_TYPES.type_escape.teachThreshold,
    ruleName: "no-unsafe-casts",
    badgeLabel: "lint: types",
    autoFixXp: xp(5),
    priyaOfferText:
      "You've blocked 3 sneaky type escapes. Ready to ban unsafe casts in our shared lint rules?",
    priyaAcceptedText: "Locked in. The compiler finally has backup.",
    autoFixToastText: "Auto-blocked unsafe type cast",
  },
  hardcoded_secret: {
    id: BUG_TYPES.hardcoded_secret.teachRuleId,
    bugType: "hardcoded_secret",
    category: BUG_TYPES.hardcoded_secret.category,
    threshold: BUG_TYPES.hardcoded_secret.teachThreshold,
    ruleName: "no-hardcoded-secrets",
    badgeLabel: "lint: secrets",
    autoFixXp: xp(6),
    priyaOfferText:
      "Three leaked keys stopped in review. Let's promote your pattern into `no-hardcoded-secrets`.",
    priyaAcceptedText: "Secret rule live. Credentials stay in env vars where they belong.",
    autoFixToastText: "Auto-scrubbed hardcoded secret",
  },
  deleted_tests: {
    id: BUG_TYPES.deleted_tests.teachRuleId,
    bugType: "deleted_tests",
    category: BUG_TYPES.deleted_tests.category,
    threshold: BUG_TYPES.deleted_tests.teachThreshold,
    ruleName: "preserve-assertions",
    badgeLabel: "lint: tests",
    autoFixXp: xp(6),
    priyaOfferText:
      "Three deleted test blocks caught. Want a lint gate that rejects skipped or deleted assertions?",
    priyaAcceptedText: "Enabled. No more green builds built on empty specs.",
    autoFixToastText: "Auto-restored deleted test",
  },
  off_by_one: {
    id: BUG_TYPES.off_by_one.teachRuleId,
    bugType: "off_by_one",
    category: BUG_TYPES.off_by_one.category,
    threshold: BUG_TYPES.off_by_one.teachThreshold,
    ruleName: "loop-bounds-check",
    badgeLabel: "lint: bounds",
    autoFixXp: xp(8),
    priyaOfferText:
      "Five off-by-one catches is real pattern mastery. Turn it into `loop-bounds-check` for the bot?",
    priyaAcceptedText: "Shipped the semantic check. Boundary loops now auto-correct.",
    autoFixToastText: "Auto-corrected loop boundary",
  },
  stub: {
    id: BUG_TYPES.stub.teachRuleId,
    bugType: "stub",
    category: BUG_TYPES.stub.category,
    threshold: BUG_TYPES.stub.teachThreshold,
    ruleName: "no-stub-handlers",
    badgeLabel: "lint: stubs",
    autoFixXp: xp(8),
    priyaOfferText:
      "You've caught 5 fake stub handlers. Let's teach the bot `no-stub-handlers` so placeholders never pass.",
    priyaAcceptedText: "Rule active. Empty placeholder handlers get rewritten automatically.",
    autoFixToastText: "Auto-implemented stub handler",
  },
  n_plus_one: {
    id: BUG_TYPES.n_plus_one.teachRuleId,
    bugType: "n_plus_one",
    category: BUG_TYPES.n_plus_one.category,
    threshold: BUG_TYPES.n_plus_one.teachThreshold,
    ruleName: "no-query-in-loop",
    badgeLabel: "lint: N+1",
    autoFixXp: xp(10),
    priyaOfferText:
      "Five N+1 loops caught before prod. Ready to codify `no-query-in-loop` into our query analyzer?",
    priyaAcceptedText: "Analyzer updated. Looped DB queries now batch themselves automatically.",
    autoFixToastText: "Auto-batched N+1 query",
  },
  agent_wandered: {
    id: BUG_TYPES.agent_wandered.teachRuleId,
    bugType: "agent_wandered",
    category: BUG_TYPES.agent_wandered.category,
    threshold: BUG_TYPES.agent_wandered.teachThreshold,
    ruleName: "scope-guard",
    badgeLabel: "lint: scope",
    autoFixXp: xp(8),
    priyaOfferText:
      "Caught 5 wandering diffs outside ticket scope. Want me to add `scope-guard` to lock file boundaries?",
    priyaAcceptedText: "Scope guard armed. Stray edits outside the ticket get reverted on sight.",
    autoFixToastText: "Auto-reverted stray file edit",
  },
} as const satisfies Readonly<Record<BugType, TeachRuleDef>>;

/** Ordered list of all 10 Teach-the-Bot rules. */
export const TEACH_RULE_LIST: readonly TeachRuleDef[] = Object.values(TEACH_RULES);

/** Copy and trust tuning when Priya catches a bug that slipped past player review (V9). */
export const PRIYA_CAUGHT_YOUR_BUG_COPY = {
  headline: "Priya caught your bug",
  trustDeltaOnCatch: -6,
  trustDeltaOnCleanPr: 4,
  trustDeltaOnTeachRule: 10,
  initialTrust: 25,
  maxTrust: 100,
  skipBoilerplateTrustThreshold: 65,
  linesByBugType: {
    hallucinated_import: "Priya caught your bug: that package does not exist anywhere on earth.",
    off_by_one: "Priya caught your bug: `<= length` again. Check the loop ceiling.",
    null_check: "Priya caught your bug: nullable record dereferenced without a guard.",
    missing_await: "Priya caught your bug: floating promise dropped after the response closed.",
    type_escape: "Priya caught your bug: silencing the compiler doesn't fix the payload.",
    deleted_tests: "Priya caught your bug: deleting the failing test does not count as a fix.",
    hardcoded_secret: "Priya caught your bug: rotate that key right now. Not in client code.",
    stub: "Priya caught your bug: this handler literally throws 'not implemented'.",
    n_plus_one: "Priya caught your bug: database query inside a loop will melt prod.",
    agent_wandered: "Priya caught your bug: why did a UI ticket rewrite auth middleware?",
  },
} as const satisfies {
  readonly headline: string;
  readonly trustDeltaOnCatch: number;
  readonly trustDeltaOnCleanPr: number;
  readonly trustDeltaOnTeachRule: number;
  readonly initialTrust: number;
  readonly maxTrust: number;
  readonly skipBoilerplateTrustThreshold: number;
  readonly linesByBugType: Readonly<Record<BugType, string>>;
};

/** Ordered Priya trust milestones culminating in skipping boilerplate review. */
export const PRIYA_TRUST_MILESTONES: readonly PriyaTrustMilestoneDef[] = [
  {
    id: "priya_trust_40",
    minTrust: 40,
    title: "Fast-Track Notes",
    unlockKey: "faster_review",
    priyaMessage: "Your diffs are getting cleaner. I'll prioritize your PRs in my queue.",
  },
  {
    id: "priya_trust_65",
    minTrust: 65,
    title: "Boilerplate Auto-Signoff",
    unlockKey: "skip_boilerplate",
    priyaMessage:
      "You've earned my trust. I'm skipping boilerplate reviews on your PRs so you ship faster.",
  },
  {
    id: "priya_trust_85",
    minTrust: 85,
    title: "Staff Mentorship",
    unlockKey: "mentorship_xp",
    priyaMessage: "Solid engineering instincts. Every rule you teach earns extra review XP.",
  },
  {
    id: "priya_trust_100",
    minTrust: 100,
    title: "Principal Stamp",
    unlockKey: "principal_stamp",
    priyaMessage: "Honestly? You review like a staff engineer now. My rubber stamp is yours.",
  },
] as const;

const RULE_BY_ID: ReadonlyMap<string, TeachRuleDef> = new Map(
  TEACH_RULE_LIST.map((rule) => [rule.id, rule]),
);

/** Returns the Teach-the-Bot rule definition for a BugType. */
export function getTeachRuleForBug(bugType: BugType): TeachRuleDef {
  return TEACH_RULES[bugType];
}

/** Returns a Teach-the-Bot rule by its rule ID, or undefined if unknown. */
export function getTeachRuleById(ruleId: string): TeachRuleDef | undefined {
  return RULE_BY_ID.get(ruleId);
}
