import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import type { PullRequest } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { seconds, tokens } from "../core/units";
import { PROD_STATION, buildConveyor } from "./conveyor-model";

const ticket = getStoryTicketsForAct(1)[2];
const ticketId = ticket?.id ?? "t-x";
const base = createInitialState(1);

function pr(patch: Partial<PullRequest>): PullRequest {
  return {
    id: "pr-3",
    ticketId,
    commitHashes: [],
    stage: "review",
    stageRemainingSec: seconds(5),
    stageDurationSec: seconds(10),
    status: "active",
    ciChecksPassed: 4,
    ciChecksTotal: 4,
    bugs: [],
    reviewer: "priya",
    bounce: null,
    ...patch,
  };
}

function withPrs(pullRequests: readonly PullRequest[], state: GameState = base): GameState {
  return { ...state, pipeline: { ...state.pipeline, pullRequests } };
}

describe("buildConveyor", () => {
  it("shows an idle track with nothing in flight and parks a shipped PR at Prod", () => {
    expect(buildConveyor(base, null).stub).toBeNull();
    const shipped = buildConveyor(base, { prId: "pr-3", ticketId });
    expect(shipped.stub).toMatchObject({ station: PROD_STATION, state: "shipped" });
  });

  it("rides the focused PR at its stage with progress and a +N pill for the rest", () => {
    const second = pr({ id: "pr-9", stage: "ci" });
    const model = buildConveyor(withPrs([pr({}), second]), null);
    expect(model.stub).toMatchObject({
      label: `#${String(ticket?.number)}`,
      station: 1,
      state: "moving",
    });
    expect(model.stub?.progress01).toBeCloseTo(0.5);
    expect(model.extraCount).toBe(1);
    expect(model.cta).toBeNull();
  });

  it("warns on a bounced PR with its own 1-tap Fix (or Retry when CI flaked)", () => {
    const rich = { ...base, currencies: { ...base.currencies, tokens: tokens(50) } };
    const bounce = { bugType: "off_by_one", caughtBy: "ci", isFlaky: false } as const;
    const bounced = buildConveyor(withPrs([pr({ status: "bounced", bounce })], rich), null);
    expect(bounced.stub?.state).toBe("bounced");
    expect(bounced.cta).toEqual({ label: "Fix", command: { type: "FixBouncedPr", prId: "pr-3" } });
    expect(bounced.status).not.toContain("tap");
    const flaky = { ...bounce, isFlaky: true };
    expect(
      buildConveyor(withPrs([pr({ status: "bounced", bounce: flaky })], rich), null).cta?.label,
    ).toBe("Retry");
    const broke = { ...base, currencies: { ...base.currencies, tokens: tokens(0) } };
    expect(buildConveyor(withPrs([pr({ status: "bounced", bounce })], broke), null).cta).toBeNull();
  });
});
