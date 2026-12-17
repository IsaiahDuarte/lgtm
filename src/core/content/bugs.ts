import type { BugType } from "../domain-types";
import { ratio, users } from "../units";
import type { BugTypeDef } from "./schemas";

/**
 * Canonical defense matrix and incident telemetry for all 10 bug types (spec-v1.md §2).
 * Keyed by BugType so TypeScript enforces complete coverage at compile time.
 */
export const BUG_TYPES = {
  hallucinated_import: {
    bugType: "hallucinated_import",
    severity: "minor",
    ciCatch: { mode: "always" },
    requiresSeniorReview: false,
    practiceCatchers: ["type_check"],
    escape: { kind: "never_ships" },
    dropsCoverageOnEscape: ratio(0),
    errorCode: "ERR_MODULE_NOT_FOUND",
    incidentSummary: "Build imported a package that does not exist on npm.",
    incidentLogLines: [
      "ERROR [ERR_MODULE_NOT_FOUND] Cannot resolve '@utils/pro-retry' in claims-api",
      "FATAL [ERR_MODULE_NOT_FOUND] Worker boot failed: missing module '@utils/pro-retry'",
      "ERROR [ERR_MODULE_NOT_FOUND] Rollup chunk import threw ModuleNotFoundError",
    ],
  },
  off_by_one: {
    bugType: "off_by_one",
    severity: "minor",
    ciCatch: { mode: "coverage" },
    requiresSeniorReview: false,
    practiceCatchers: [],
    escape: { kind: "latent_incident" },
    dropsCoverageOnEscape: ratio(0),
    errorCode: "ERR_RANGE_BOUNDS",
    incidentSummary: "Loop walked past the end of the claims array and threw on undefined.",
    incidentLogLines: [
      "ERROR [ERR_RANGE_BOUNDS] Index 50 out of bounds for claimsBatch.length=50",
      "WARN  [ERR_RANGE_BOUNDS] Pagination slice returned trailing undefined item",
      "ERROR [ERR_RANGE_BOUNDS] TypeError reading 'id' at batch[items.length]",
    ],
  },
  null_check: {
    bugType: "null_check",
    severity: "minor",
    ciCatch: { mode: "coverage" },
    requiresSeniorReview: false,
    practiceCatchers: ["type_check"],
    escape: { kind: "latent_incident" },
    dropsCoverageOnEscape: ratio(0),
    errorCode: "ERR_NULL_DEREF",
    incidentSummary: "Dereferenced a nullable database record without checking for null.",
    incidentLogLines: [
      "ERROR [ERR_NULL_DEREF] TypeError: Cannot read properties of null (reading 'amount')",
      "ERROR [ERR_NULL_DEREF] claims.findUnique returned null for id=clm_84912",
      "WARN  [ERR_NULL_DEREF] 500 Internal Server Error on POST /api/claims/approve",
    ],
  },
  missing_await: {
    bugType: "missing_await",
    severity: "minor",
    ciCatch: { mode: "sometimes", chance: ratio(0.35) },
    requiresSeniorReview: false,
    practiceCatchers: ["linter"],
    escape: { kind: "latent_incident" },
    dropsCoverageOnEscape: ratio(0),
    errorCode: "ERR_UNHANDLED_PROMISE",
    incidentSummary: "Unawaited async call resolved after the HTTP response closed.",
    incidentLogLines: [
      "ERROR [ERR_UNHANDLED_PROMISE] UnhandledPromiseRejection in sendApprovalEmail()",
      "WARN  [ERR_UNHANDLED_PROMISE] Connection pool closed before floating promise settled",
      "ERROR [ERR_UNHANDLED_PROMISE] Async audit write dropped after 200 OK response",
    ],
  },
  type_escape: {
    bugType: "type_escape",
    severity: "minor",
    ciCatch: { mode: "never" },
    requiresSeniorReview: false,
    practiceCatchers: ["type_check"],
    escape: { kind: "latent_incident" },
    dropsCoverageOnEscape: ratio(0),
    errorCode: "ERR_RUNTIME_TYPE",
    incidentSummary: "Silenced compiler check allowed a string where cents were expected.",
    incidentLogLines: [
      "ERROR [ERR_RUNTIME_TYPE] Expected number for payoutCents, received '4200' (string)",
      "ERROR [ERR_RUNTIME_TYPE] NaN propagated into billing ledger after unsafe cast",
      "WARN  [ERR_RUNTIME_TYPE] Schema mismatch bypassed compile-time check",
    ],
  },
  deleted_tests: {
    bugType: "deleted_tests",
    severity: "major",
    ciCatch: { mode: "never" },
    requiresSeniorReview: false,
    practiceCatchers: ["coverage_gate"],
    escape: { kind: "coverage_debt" },
    dropsCoverageOnEscape: ratio(0.15),
    errorCode: "ERR_COVERAGE_REGRESSION",
    incidentSummary: "Deleted assertions made CI green while coverage silently dropped.",
    incidentLogLines: [
      "ERROR [ERR_COVERAGE_REGRESSION] Payout total mismatch: billed $0.00 for approved claim",
      "WARN  [ERR_COVERAGE_REGRESSION] Suite claims.spec.ts has 0 active assertions (skipped)",
      "ERROR [ERR_COVERAGE_REGRESSION] Regression escaped CI after test deletion",
    ],
  },
  hardcoded_secret: {
    bugType: "hardcoded_secret",
    severity: "critical",
    ciCatch: { mode: "never" },
    requiresSeniorReview: false,
    practiceCatchers: ["secret_scanner"],
    escape: { kind: "latent_incident" },
    dropsCoverageOnEscape: ratio(0),
    errorCode: "ERR_SECRET_LEAK",
    incidentSummary: "Production API credential shipped directly inside client bundle.",
    incidentLogLines: [
      "ALERT [ERR_SECRET_LEAK] Credential pattern detected in public bundle main.js",
      "FATAL [ERR_SECRET_LEAK] Unauthorized billing API burst from external IP 198.51.100.42",
      "ALERT [ERR_SECRET_LEAK] Key rotation required immediately for bluefin-prod-token",
    ],
  },
  stub: {
    bugType: "stub",
    severity: "major",
    ciCatch: { mode: "sometimes", chance: ratio(0.4) },
    ciSkillCatchEffect: "ci_catches_stubs",
    requiresSeniorReview: false,
    practiceCatchers: [],
    escape: { kind: "bug_ticket" },
    dropsCoverageOnEscape: ratio(0),
    errorCode: "ERR_NOT_IMPLEMENTED",
    incidentSummary: "Unfinished stub handler threw in production when a customer clicked submit.",
    incidentLogLines: [
      "ERROR [ERR_NOT_IMPLEMENTED] Error: not implemented at submitClaimHandler()",
      "ERROR [ERR_NOT_IMPLEMENTED] Claim #4419 dropped by placeholder stub in prod",
      "WARN  [ERR_NOT_IMPLEMENTED] Customer support ticket spike on /api/claims/submit",
    ],
  },
  n_plus_one: {
    bugType: "n_plus_one",
    severity: "major",
    ciCatch: { mode: "never" },
    requiresSeniorReview: true,
    practiceCatchers: [],
    escape: { kind: "threshold_incident", minUsers: users(500) },
    dropsCoverageOnEscape: ratio(0),
    errorCode: "ERR_DB_POOL_EXHAUSTED",
    incidentSummary: "Database query inside a loop saturated connection pool under load.",
    incidentLogLines: [
      "ERROR [ERR_DB_POOL_EXHAUSTED] Timed out waiting for pg connection after 10000ms",
      "WARN  [ERR_DB_POOL_EXHAUSTED] 1,420 sequential SELECT queries issued for single request",
      "FATAL [ERR_DB_POOL_EXHAUSTED] Read replica CPU pinned at 100% on /api/claims/list",
    ],
  },
  agent_wandered: {
    bugType: "agent_wandered",
    severity: "major",
    ciCatch: { mode: "sometimes", chance: ratio(0.3) },
    requiresSeniorReview: false,
    practiceCatchers: [],
    escape: { kind: "latent_incident" },
    dropsCoverageOnEscape: ratio(0),
    errorCode: "ERR_UNEXPECTED_DIFF",
    incidentSummary: "Model silently rewrote an unrelated auth middleware file during a UI ticket.",
    incidentLogLines: [
      "ERROR [ERR_UNEXPECTED_DIFF] Auth middleware rejected valid session cookies after UI deploy",
      "WARN  [ERR_UNEXPECTED_DIFF] Unrelated file src/auth/session.ts modified (+412 -388)",
      "ERROR [ERR_UNEXPECTED_DIFF] 401 Unauthorized spike across all Bluefin portal routes",
    ],
  },
} as const satisfies Readonly<Record<BugType, BugTypeDef>>;

/** Ordered list of all canonical bug type definitions. */
export const BUG_TYPE_LIST: readonly BugTypeDef[] = Object.values(BUG_TYPES);

/** Returns the canonical BugTypeDef for a given BugType. */
export function getBugTypeDef(bugType: BugType): BugTypeDef {
  return BUG_TYPES[bugType];
}
