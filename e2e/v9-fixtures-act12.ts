/**
 * Act 1 & Era 2 Foreman GameState fixtures for V9 E2E verification and visual review.
 */
import type { EditorHunk, QueuedReviewItem } from "../src/core/domain-types";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { createDefaultEra2Seats } from "../src/core/state-v9";
import { dollars, hunkCount, ratio, seconds, tokens, xp } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { withRichSquawk, withTipsDismissed } from "./v2-helpers";

function makeQueuedReview(index: number, ticketId: string): QueuedReviewItem {
  return {
    id: `qr-v9-${String(index)}`,
    hunkId: `hk-v9-q-${String(index)}`,
    commitHash: `v9c0${String(index)}`,
    prId: null,
    ticketId,
    lines: [{ lineNumber: 1, kind: "add", text: "return `<span>${label}</span>`;" }],
    bug: null,
    queuedAtSec: seconds(20 + index),
  };
}

function makeRiskyFoldLintHunk(ticketId: string): EditorHunk {
  return {
    id: "hk-v9-risky-1",
    laneIndex: 0,
    ticketId,
    templateId: "tpl-v9-risky",
    filePath: "src/auth/billing.ts",
    lines: [
      { lineNumber: 1, kind: "context", text: "import type { Session } from './types';" },
      { lineNumber: 2, kind: "context", text: "import { readEnv } from './env';" },
      { lineNumber: 3, kind: "add", text: "const secret = readEnv('BILLING_TOKEN');" },
      { lineNumber: 4, kind: "add", text: "if (!session?.userId) return { ok: false };" },
      {
        lineNumber: 5,
        kind: "context",
        text: "export function isReady() { return Boolean(secret); }",
      },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(42),
    riskTag: "risky",
    autoFixedByRule: "lint_null_check",
  };
}

function makeBoilerplateHunk(id: string, ticketId: string, filePath: string): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId,
    templateId: "tpl-v9-bp",
    filePath,
    lines: [
      { lineNumber: 1, kind: "context", text: "// Copy polish" },
      { lineNumber: 2, kind: "add", text: "export const BUTTON_TONE = 'accent';" },
    ],
    status: "pending",
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(44),
    riskTag: "boilerplate",
  };
}

function makeAct1TeachState(base: GameState["v9"]["teach"]): GameState["v9"]["teach"] {
  return {
    ...base,
    catchesByBugType: { null_check: 3, off_by_one: 5 },
    unlockedRuleIds: ["lint_null_check"],
    unlockedBugTypes: ["null_check"],
    autoFixedCount: 2,
    priyaCaughtCount: 3,
    priyaTrust: 68,
    priyaSkipsBoilerplate: true,
    pendingOffer: { ruleId: "lint_off_by_one", bugType: "off_by_one", offeredAtSec: seconds(40) },
  };
}

/** Act 1 state with Prompt Latch, Batch Skim, Priya trust, Teach-the-Bot DM, and optional live hunks. */
export function buildAct1V9State(options: { readonly includeActiveHunks: boolean }): GameState {
  const base = withTipsDismissed(withRichSquawk(createInitialState(2026)));
  const ticketId = "t-03-loading-spinner";
  const hunks = options.includeActiveHunks
    ? [
        makeRiskyFoldLintHunk(ticketId),
        makeBoilerplateHunk("hk-v9-bp-1", ticketId, "src/ui/button.css"),
        makeBoilerplateHunk("hk-v9-bp-2", ticketId, "src/ui/spinner.css"),
      ]
    : [];
  return {
    ...base,
    currencies: { ...base.currencies, dollars: dollars(120), tokens: tokens(10), xp: xp(40) },
    sprint: {
      ...base.sprint,
      activeTicketId: ticketId,
      hunksCommittedInTicket: hunkCount(1),
      hunksRequiredForTicket: hunkCount(5),
    },
    editor: { ...base.editor, hunks },
    reviewQueue: [makeQueuedReview(1, ticketId), makeQueuedReview(2, ticketId)],
    upgrades: {
      ...base.upgrades,
      tools: { ...base.upgrades.tools, prompt_latch: 1, pair_agent_lite: 1 },
      skills: { ...base.upgrades.skills, skim_accuracy: 2 },
    },
    tutorial: { ...base.tutorial, firstIncidentScripted: true },
    stats: { ...base.stats, ticketsShipped: 5, careerTicketsShipped: 5 },
    v9: {
      ...base.v9,
      promptLatchActive: !options.includeActiveHunks,
      collapsedBoilerplateReview: true,
      teach: makeAct1TeachState(base.v9.teach),
    },
  };
}

function makeForemanHunk(
  id: string,
  ticketId: string,
  filePath: string,
  handoff?: EditorHunk["handoff"],
): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId,
    templateId: "tpl-v9-e2",
    filePath,
    lines: [{ lineNumber: 1, kind: "add", text: "return await ledger.commit();" }],
    status: "pending",
    streamProgress: ratio(1),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(120),
    riskTag: "logic",
    ...(handoff !== undefined ? { handoff } : {}),
  };
}

function buildForemanHunks(ticketId: string): readonly EditorHunk[] {
  return [
    makeForemanHunk("hk-e2-unrev", ticketId, "src/ui/badge.tsx"),
    makeForemanHunk("hk-e2-ok", ticketId, "src/api/metrics.ts", {
      reviewedByTier: "fast",
      handoffState: "approved",
      confidence: ratio(0.78),
      reviewerNote: "Great catch! LGTM",
    }),
    makeForemanHunk("hk-e2-flag", ticketId, "src/auth/payout.ts", {
      reviewedByTier: "workhorse",
      handoffState: "flagged",
      confidence: ratio(0.86),
      reviewerNote: "Flagged potential null check",
    }),
  ];
}

/** Era 2 Foreman state with Coder/Reviewer seats, flagged+approved+unreviewed handoffs, and stances. */
export function buildEra2ForemanV9State(): GameState {
  const act2 = withTipsDismissed(withRichSquawk(createDevActState(2026, 2)));
  const ticketId = act2.sprint.activeTicketId ?? "t2-01-dashboard-shell";
  const models = [...new Set([...act2.model.unlockedModelIds, "quill-chat", "quill-agent"])];
  return {
    ...act2,
    currencies: {
      ...act2.currencies,
      dollars: dollars(640),
      tokens: tokens(act2.currencies.tokenCap),
    },
    model: {
      ...act2.model,
      activeModelId: "quill-chat",
      availableModelIds: models,
      unlockedModelIds: models,
    },
    editor: { ...act2.editor, hunks: buildForemanHunks(ticketId) },
    upgrades: {
      ...act2.upgrades,
      tools: { ...act2.upgrades.tools, yolo_mode_unlock: 1, friday_deploys_unlock: 1 },
      toggles: { yoloMode: false, fridayDeploys: false },
    },
    v9: { ...act2.v9, org: { ...act2.v9.org, seats: createDefaultEra2Seats("fast", "workhorse") } },
  };
}
