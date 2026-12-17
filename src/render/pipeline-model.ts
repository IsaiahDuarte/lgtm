/**
 * Pure presentation model for the pipeline strip (no DOM): which PR each stage column shows,
 * how a PR reads (status text, aria label, the command a tap sends) and the one actionable PR.
 */
import { assertNever } from "../core/assert";
import type { Command } from "../core/commands";
import type {
  BugCatcher,
  BugType,
  PipelineStage,
  PullRequest,
  PullRequestStatus,
} from "../core/domain-types";

/** Visual columns of the strip; core's `deploy` stage is shown as the Prod column. */
export type StageColumnId = "ci" | "review" | "merge" | "prod";

export interface StageColumnDef {
  readonly id: StageColumnId;
  readonly label: string;
  readonly iconId: string;
  readonly ariaName: string;
}

export const STAGE_COLUMNS: readonly StageColumnDef[] = [
  { id: "ci", label: "CI", iconId: "ci", ariaName: "CI" },
  { id: "review", label: "Review", iconId: "eye", ariaName: "review" },
  { id: "merge", label: "Merge", iconId: "merge", ariaName: "merge" },
  { id: "prod", label: "Prod", iconId: "rocket", ariaName: "prod" },
];

const COLUMN_FOR_STAGE: Readonly<Record<PipelineStage, StageColumnId>> = {
  ci: "ci",
  review: "review",
  merge: "merge",
  deploy: "prod",
};

const STAGE_ORDER: Readonly<Record<PipelineStage, number>> = {
  ci: 0,
  review: 1,
  merge: 2,
  deploy: 3,
};

/** Lower shows first: the tappable PR wins the single visible slot of a column. */
const STATUS_PRIORITY: Readonly<Record<PullRequestStatus, number>> = {
  waiting_manual: 0,
  bounced: 1,
  active: 2,
};

const BUG_LABELS: Readonly<Record<BugType, string>> = {
  hallucinated_import: "Hallucinated import",
  off_by_one: "Off-by-one",
  null_check: "Missing null check",
  missing_await: "Missing await",
  type_escape: "Type escape",
  deleted_tests: "Deleted tests",
  hardcoded_secret: "Hardcoded secret",
  stub: "Stub",
  n_plus_one: "N+1 query",
  agent_wandered: "Agent wandered",
};

const CATCHER_PHRASES: Readonly<Record<BugCatcher, string>> = {
  ci: "caught in CI",
  priya: "caught by Priya",
  bot: "caught by the review bot",
};

interface ManualCopy {
  readonly status: string;
  readonly iconId: string;
  readonly aria: (prNumber: string) => string;
}

const MANUAL_COPY: Readonly<Record<PipelineStage, ManualCopy>> = {
  ci: { status: "Tap run", iconId: "ci", aria: (n) => `Run CI for PR ${n}` },
  review: { status: "Tap approve", iconId: "eye", aria: (n) => `Approve PR ${n}` },
  merge: { status: "Tap merge", iconId: "merge", aria: (n) => `Merge PR ${n}` },
  deploy: { status: "Tap deploy", iconId: "rocket", aria: (n) => `Deploy PR ${n} to prod` },
};

const SECONDS_PER_MINUTE = 60;
const SECONDS_PAD = 2;

/** Maps a core pipeline stage to the strip column it is drawn in. */
export function columnForStage(stage: PipelineStage): StageColumnId {
  return COLUMN_FOR_STAGE[stage];
}

/** Human label for a bug category; tolerates a missing (null) bug type. */
export function bugLabel(bugType: BugType | null): string {
  return bugType === null ? "Bug" : BUG_LABELS[bugType];
}

/** Display number of a PR id ("pr-44" → "44"); falls back to the raw id. */
export function prNumber(prId: string): string {
  return /(\d+)$/.exec(prId)?.[1] ?? prId;
}

/** Compact m:ss for remaining seconds (rounded up so "0:00" only shows when done). */
export function formatShortDuration(totalSec: number): string {
  const whole = Math.max(0, Math.ceil(totalSec));
  const minutes = Math.floor(whole / SECONDS_PER_MINUTE);
  const rest = String(whole % SECONDS_PER_MINUTE).padStart(SECONDS_PAD, "0");
  return `${String(minutes)}:${rest}`;
}

function secondsPhrase(totalSec: number): string {
  const whole = Math.max(0, Math.ceil(totalSec));
  return whole === 1 ? "1 second left" : `${String(whole)} seconds left`;
}

export interface StageColumnModel {
  readonly column: StageColumnDef;
  readonly lead: PullRequest | null;
  readonly extraCount: number;
}

function comparePriority(a: PullRequest, b: PullRequest): number {
  return STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
}

/** Groups PRs into the four columns; each column shows one lead PR plus a "+N" overflow count. */
export function buildStageColumns(prs: readonly PullRequest[]): readonly StageColumnModel[] {
  return STAGE_COLUMNS.map((column) => {
    const inColumn = prs.filter((pr) => columnForStage(pr.stage) === column.id);
    const sorted = [...inColumn].sort(comparePriority);
    return { column, lead: sorted[0] ?? null, extraCount: Math.max(0, inColumn.length - 1) };
  });
}

/** The one PR that gets the accent: the furthest-along PR waiting for a manual tap. */
export function pickActionPrId(prs: readonly PullRequest[]): string | null {
  let best: PullRequest | null = null;
  for (const pr of prs) {
    if (pr.status !== "waiting_manual") continue;
    if (best === null || STAGE_ORDER[pr.stage] > STAGE_ORDER[best.stage]) best = pr;
  }
  return best?.id ?? null;
}

export type PrTone = "plain" | "action" | "bounced" | "shipped";

export interface PrDisplay {
  readonly prId: string;
  readonly idText: string;
  readonly tone: PrTone;
  readonly iconId: string | null;
  readonly showPriya: boolean;
  readonly ticksPassed: number;
  readonly ticksTotal: number;
  readonly statusText: string;
  readonly ariaLabel: string;
  readonly command: Command | null;
}

const BLANK_DISPLAY = {
  iconId: null,
  showPriya: false,
  ticksPassed: 0,
  ticksTotal: 0,
  command: null,
} as const;

function describeBounced(pr: PullRequest, n: string): PrDisplay {
  const isFlaky = pr.bounce?.isFlaky ?? false;
  const label = isFlaky ? "Flaky CI" : bugLabel(pr.bounce?.bugType ?? null);
  const catcher = pr.bounce ? ` ${CATCHER_PHRASES[pr.bounce.caughtBy]}` : "";
  return {
    ...BLANK_DISPLAY,
    prId: pr.id,
    idText: `#${n}`,
    tone: "bounced",
    iconId: "x",
    statusText: isFlaky ? `Retry · ${label}` : `Fix · ${label}`,
    ariaLabel: isFlaky
      ? `PR ${n} bounced by flaky CI. Tap to retry.`
      : `PR ${n} bounced: ${label.toLowerCase()}${catcher}. Tap to fix.`,
    command: { type: "FixBouncedPr", prId: pr.id },
  };
}

function describeManual(pr: PullRequest, n: string, isAction: boolean): PrDisplay {
  const copy = MANUAL_COPY[pr.stage];
  return {
    ...BLANK_DISPLAY,
    prId: pr.id,
    idText: `#${n}`,
    tone: isAction ? "action" : "plain",
    iconId: copy.iconId,
    statusText: copy.status,
    ariaLabel: copy.aria(n),
    command: { type: "ManualAdvancePr", prId: pr.id },
  };
}

function describeCi(pr: PullRequest, n: string): PrDisplay {
  const base = { ...BLANK_DISPLAY, prId: pr.id, idText: `#${n}`, tone: "plain" as const };
  if (pr.ciChecksTotal <= 0) {
    const left = secondsPhrase(pr.stageRemainingSec);
    return {
      ...base,
      iconId: "ci",
      statusText: `Running ${formatShortDuration(pr.stageRemainingSec)}`,
      ariaLabel: `PR ${n} in CI, ${left}`,
    };
  }
  const passed = Math.min(pr.ciChecksPassed, pr.ciChecksTotal);
  const total = String(pr.ciChecksTotal);
  return {
    ...base,
    ticksPassed: passed,
    ticksTotal: pr.ciChecksTotal,
    statusText: `${String(passed)}/${total} tests`,
    ariaLabel: `PR ${n} in CI, ${String(passed)} of ${total} tests passed`,
  };
}

function describeReview(pr: PullRequest, n: string): PrDisplay {
  const left = secondsPhrase(pr.stageRemainingSec);
  const time = formatShortDuration(pr.stageRemainingSec);
  const base = { ...BLANK_DISPLAY, prId: pr.id, idText: `#${n}`, tone: "plain" as const };
  if (pr.reviewer === "priya") {
    return {
      ...base,
      showPriya: true,
      statusText: time,
      ariaLabel: `PR ${n} in review by Priya, ${left}`,
    };
  }
  if (pr.reviewer === "bot") {
    const ariaLabel = `PR ${n} in review by the review bot, ${left}`;
    return { ...base, iconId: "quill", statusText: time, ariaLabel };
  }
  return {
    ...base,
    iconId: "eye",
    statusText: time,
    ariaLabel: `PR ${n} waiting for review, ${left}`,
  };
}

function describeMoving(pr: PullRequest, n: string, verb: string, aria: string): PrDisplay {
  return {
    ...BLANK_DISPLAY,
    prId: pr.id,
    idText: `#${n}`,
    tone: "plain",
    iconId: pr.stage === "deploy" ? "rocket" : "merge",
    statusText: `${verb} ${formatShortDuration(pr.stageRemainingSec)}`,
    ariaLabel: `PR ${n} ${aria}, ${secondsPhrase(pr.stageRemainingSec)}`,
  };
}

function describeActive(pr: PullRequest, n: string): PrDisplay {
  switch (pr.stage) {
    case "ci":
      return describeCi(pr, n);
    case "review":
      return describeReview(pr, n);
    case "merge":
      return describeMoving(pr, n, "Merging", "merging");
    case "deploy":
      return describeMoving(pr, n, "Deploying", "deploying to prod");
    default:
      return assertNever(pr.stage);
  }
}

/** Everything the strip needs to draw one PR button (`isAction` = it owns the accent). */
export function describePr(pr: PullRequest, isAction: boolean): PrDisplay {
  const n = prNumber(pr.id);
  if (pr.status === "bounced") return describeBounced(pr, n);
  if (pr.status === "waiting_manual") return describeManual(pr, n, isAction);
  return describeActive(pr, n);
}

/** The brief "✓ Shipped" flash shown in the Prod column after a ticket ships. */
export function describeShipped(prId: string): PrDisplay {
  const n = prNumber(prId);
  return {
    ...BLANK_DISPLAY,
    prId,
    idText: `#${n}`,
    tone: "shipped",
    iconId: "check",
    statusText: "Shipped",
    ariaLabel: `PR ${n} shipped to prod`,
  };
}
