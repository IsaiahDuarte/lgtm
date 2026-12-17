import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import type { BugCatcher, EditorHunk, PullRequest } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { ratio, seconds, tokens } from "../core/units";
import { PR_STEPS, buildPrStrip, pickLeadPr } from "./pr-strip-model";

const ticket = getStoryTicketsForAct(1)[0];
const ticketId = ticket?.id ?? "t-x";

function pr(patch: Partial<PullRequest>): PullRequest {
  return {
    id: "pr-3",
    ticketId,
    commitHashes: [],
    stage: "ci",
    stageRemainingSec: seconds(12),
    stageDurationSec: seconds(20),
    status: "active",
    ciChecksPassed: 2,
    ciChecksTotal: 4,
    bugs: [],
    reviewer: "priya",
    bounce: null,
    ...patch,
  };
}

function bounce(caughtBy: BugCatcher, isFlaky = false): PullRequest["bounce"] {
  return { bugType: "off_by_one", caughtBy, isFlaky };
}

const base = createInitialState(1);

function withPrs(pullRequests: readonly PullRequest[], state: GameState = base): GameState {
  return { ...state, pipeline: { ...state.pipeline, pullRequests } };
}

describe("buildPrStrip: recessed shipping tray + elevated action/bounced alerts", () => {
  it("hides with nothing in flight and flashes a shipped PR", () => {
    expect(buildPrStrip(base, null)).toBeNull();
    const shipped = buildPrStrip(base, { prId: "pr-3", ticketId });
    expect(shipped).toMatchObject({
      tone: "shipped",
      step: PR_STEPS,
      status: "Shipped to users ✓",
    });
    expect(shipped?.heading).toBe(`Shipped PR #${String(ticket?.number)}`);
  });

  it("narrates a moving PR concisely as Shipping PR #N · Tests 2/4", () => {
    const model = buildPrStrip(withPrs([pr({})]), null);
    expect(model?.heading).toBe(`Shipping PR #${String(ticket?.number)}`);
    expect(model?.status).toBe("Tests 2/4");
    const status = (patch: Partial<PullRequest>): string =>
      buildPrStrip(withPrs([pr(patch)]), null)?.status ?? "";
    expect(status({ ciChecksTotal: 0 })).toMatch(/^Tests… /);
    expect(status({ stage: "review" })).toMatch(/^Priya reviewing · /);
    expect(status({ stage: "review", reviewer: "bot" })).toMatch(/^Bot checking · /);
    expect(status({ stage: "review", reviewer: "none" })).toMatch(/^In review · /);
    expect(status({ stage: "merge" })).toMatch(/^Merging · /);
    expect(status({ stage: "deploy" })).toMatch(/^Deploying · /);
  });

  it("elevates PR #N on action/bounced and points at the dock when it already offers the tap", () => {
    const ready = buildPrStrip(withPrs([pr({ stage: "merge", status: "waiting_manual" })]), null);
    expect(ready).toMatchObject({
      heading: `PR #${String(ticket?.number)}`,
      tone: "action",
      status: "Ready to merge — tap Merge below",
    });
    expect(ready?.action).toBeNull();
    const bounced = buildPrStrip(withPrs([pr({ status: "bounced", bounce: bounce("ci") })]), null);
    expect(bounced).toMatchObject({
      heading: `PR #${String(ticket?.number)}`,
      tone: "bounced",
      status: "Bug caught in CI — tap Fix below",
    });
  });

  it("offers its own action while the dock is busy judging a change", () => {
    const pending: EditorHunk = {
      id: "h-1",
      laneIndex: 0,
      ticketId,
      templateId: "x",
      filePath: "src/a.ts",
      lines: [{ kind: "add", text: "x", lineNumber: 1 }],
      status: "pending",
      streamProgress: ratio(1),
      bug: null,
      reviewedByPlayer: false,
      createdAtSec: seconds(0),
    };
    const editor = { ...base.editor, hunks: [pending] };
    const busy = withPrs([pr({ status: "bounced", bounce: bounce("priya", true) })], {
      ...base,
      editor,
    });
    const model = buildPrStrip(busy, null);
    expect(model?.status).toBe("Flaky CI");
    expect(model?.action).toMatchObject({ label: "Retry", command: { type: "FixBouncedPr" } });
  });

  it("waits for tokens before a fix and counts extra PRs", () => {
    const broke = { ...base, currencies: { ...base.currencies, tokens: tokens(0) } };
    const prs = [pr({ status: "bounced", bounce: bounce("bot") }), pr({ id: "pr-4" })];
    const model = buildPrStrip(withPrs(prs, broke), null);
    expect(model?.status).toBe("Bug caught by the review bot — fix when tokens refill");
    expect(model?.extraCount).toBe(1);
    expect(model?.ariaLabel).toMatch(/1 more in flight$/);
  });
});

describe("pickLeadPr", () => {
  it("prefers bounced, then waiting, then furthest along", () => {
    const ci = pr({ id: "pr-1" });
    const deploy = pr({ id: "pr-2", stage: "deploy" });
    expect(pickLeadPr([ci, deploy])?.id).toBe("pr-2");
    expect(pickLeadPr([])).toBeNull();
    const waiting = pr({ id: "pr-5", status: "waiting_manual" });
    expect(pickLeadPr([deploy, waiting])?.id).toBe("pr-5");
    const bounced = pr({ id: "pr-6", status: "bounced", bounce: bounce("ci") });
    expect(pickLeadPr([waiting, bounced])?.id).toBe("pr-6");
  });
});
