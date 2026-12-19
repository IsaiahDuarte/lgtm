import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import type { EditorHunk } from "../core/domain-types";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { ratio, seconds } from "../core/units";
import {
  DEBT_HAZARD_PCT,
  buildAgentPill,
  buildDebtCell,
  buildMergeLord,
  buildOpsStrip,
  isOpsStripVisible,
} from "./ops-strip-model";

const ticketId = getStoryTicketsForAct(1)[0]?.id ?? "t-01-fix-typo";

function actState(act: 1 | 2 | 3): GameState {
  const base = createInitialState(1);
  return { ...base, clock: { ...base.clock, act } };
}

function makeHunk(id: string, status: EditorHunk["status"]): EditorHunk {
  return {
    id,
    laneIndex: 0,
    ticketId,
    templateId: "missing",
    filePath: "src/app.ts",
    lines: [],
    status,
    streamProgress: ratio(0.5),
    bug: null,
    reviewedByPlayer: false,
    createdAtSec: seconds(1),
  };
}

describe("ops-strip-model", () => {
  it("hides the ops strip unless Era 2+ has an urgent/active action (Rewrite, Merge Lord, Autopilot)", () => {
    expect(isOpsStripVisible(actState(1))).toBe(false);
    expect(isOpsStripVisible(actState(2))).toBe(false);
    expect(isOpsStripVisible(actState(3))).toBe(false);

    const act2 = actState(2);
    const rewriteReady: GameState = {
      ...act2,
      v6: { ...act2.v6, debt: { ...act2.v6.debt, level01: ratio(1) } },
    };
    expect(isOpsStripVisible(rewriteReady)).toBe(true);

    const passiveDebt: GameState = {
      ...act2,
      v6: { ...act2.v6, debt: { ...act2.v6.debt, level01: ratio(0.48) } },
    };
    expect(isOpsStripVisible(passiveDebt)).toBe(false);

    const lordActive: GameState = {
      ...actState(3),
      v6: {
        ...actState(3).v6,
        quirks: { ...actState(3).v6.quirks, mergeLordRemainingSec: seconds(15) },
      },
    };
    expect(isOpsStripVisible(lordActive)).toBe(true);

    const apOffered: GameState = {
      ...act2,
      v6: { ...act2.v6, autopilot: { ...act2.v6.autopilot, phase: "offered" } },
    };
    expect(isOpsStripVisible(apOffered)).toBe(true);

    const apRunning: GameState = {
      ...act2,
      v6: { ...act2.v6, autopilot: { ...act2.v6.autopilot, phase: "running" } },
    };
    expect(isOpsStripVisible(apRunning)).toBe(true);

    const finale: GameState = {
      ...rewriteReady,
      clock: { ...rewriteReady.clock, act: 3 },
      ending: {
        chosenEndingId: "ending_lgtm_chaos",
        unlockedEndingIds: ["ending_lgtm_chaos"],
        endlessUnlocked: true,
        endlessActive: false,
        reachedAtSec: seconds(100),
      },
    };
    expect(isOpsStripVisible(finale)).toBe(false);
  });

  it("builds the debt cell with calm/warn/danger tones, hazard flag at >=80%, and Rewrite CTA at 100%", () => {
    expect(buildDebtCell(actState(1))).toBeNull();
    const act2 = actState(2);
    const highDebt: GameState = {
      ...act2,
      v6: { ...act2.v6, debt: { ...act2.v6.debt, level01: ratio(0.85) } },
    };
    const danger = buildDebtCell(highDebt);
    expect(danger?.pct).toBe(85);
    expect(danger?.tone).toBe("danger");
    expect(danger?.isHazard).toBe(true);
    expect(DEBT_HAZARD_PCT).toBe(80);
    expect(danger?.canRewrite).toBe(false);

    const fullDebt: GameState = {
      ...act2,
      v6: { ...act2.v6, debt: { ...act2.v6.debt, level01: ratio(1) } },
    };
    expect(buildDebtCell(fullDebt)?.canRewrite).toBe(true);
  });

  it("reports agent status (writing / waiting / idle), pending queue count, and Merge Lord pips/badge", () => {
    const act2 = actState(2);
    const streaming: GameState = {
      ...act2,
      editor: { ...act2.editor, hunks: [makeHunk("h1", "streaming"), makeHunk("h2", "pending")] },
    };
    expect(buildAgentPill(streaming)).toMatchObject({
      status: "writing",
      statusText: "writing",
      queued: 1,
      queuedText: "1 queued",
    });

    const waiting: GameState = {
      ...act2,
      editor: { ...act2.editor, hunks: [makeHunk("h1", "pending")] },
    };
    expect(buildAgentPill(waiting).status).toBe("waiting");
    expect(buildAgentPill(act2).status).toBe("idle");

    const swarm: GameState = {
      ...actState(3),
      model: { ...actState(3).model, activeModelId: "quill-swarm" },
      v6: {
        ...actState(3).v6,
        quirks: {
          ...actState(3).v6.quirks,
          mergeLordChain: 2,
          mergeLordRemainingSec: seconds(0),
        },
      },
    };
    const lordPips = buildMergeLord(swarm);
    expect(lordPips.visible).toBe(true);
    expect(lordPips.isActive).toBe(false);
    expect(lordPips.pips.filter(Boolean)).toHaveLength(2);

    const activeLord: GameState = {
      ...swarm,
      v6: {
        ...swarm.v6,
        quirks: { ...swarm.v6.quirks, mergeLordRemainingSec: seconds(24) },
      },
    };
    const strip = buildOpsStrip(activeLord);
    expect(strip.mergeLord.isActive).toBe(true);
    expect(strip.mergeLord.badge).toContain("MERGE LORD");
    expect(strip.mergeLord.badge).toContain("0:24");
    expect(strip.agent.modelName).toBe("Teraflop Megacluster");
  });

  it("displays canonical Teraflop tier names in the agent pill (never legacy Quill names)", () => {
    const act2 = actState(2);
    const cases = [
      ["tab-complete", "Tab-complete"],
      ["quill-chat", "Teraflop Toaster"],
      ["quill-agent", "Teraflop Workstation"],
      ["quill-3-reasoning", "Teraflop Mainframe"],
      ["quill-swarm", "Teraflop Megacluster"],
    ] as const;
    for (const [modelId, expected] of cases) {
      const pill = buildAgentPill({ ...act2, model: { ...act2.model, activeModelId: modelId } });
      expect(pill.modelName).toBe(expected);
      expect(pill.modelName).not.toMatch(/Quill/i);
    }
  });
});
