import { describe, expect, it } from "vitest";
import { makeBugTicketId, makeFillerTicketId } from "../progression/tickets";
import { ACT_BOSSES, GAME_ENDINGS, JOB_HOP_PERKS } from "./act23/bosses-endings";
import { BUG_TYPE_LIST } from "./bugs";
import { CHARACTERS } from "./characters";
import { ACT1_MILESTONE_COPY } from "./copy";
import { CORE_TUNING, EVENTS_TUNING } from "./events";
import { ACT1_MILESTONES } from "./milestones";
import {
  ALL_HUNK_TEMPLATES,
  ALL_MODELS,
  ALL_SQUAWK_LINES,
  ALL_TICKETS,
  ALL_UPGRADES,
  ALL_UPGRADE_COPY,
  getHunkTemplatesForAct,
  getModelCapabilities,
  getModelDef,
  getSquawkLineDef,
  getStoryTicketsForAct,
  getTicketDef,
  getTicketsForAct,
  getUpgradeCopy,
  getUpgradeDef,
} from "./catalog";
import { validateContentCatalog, validateV1Content } from "./validate";

describe("unified V1 content catalog", () => {
  it("exposes all 5 models, 54 upgrades, 72 tickets, 152 templates, and 380 Squawk lines", () => {
    expect(ALL_MODELS).toHaveLength(5);
    expect(ALL_UPGRADES).toHaveLength(54);
    expect(ALL_TICKETS).toHaveLength(72);
    expect(ALL_HUNK_TEMPLATES).toHaveLength(152);
    expect(ALL_SQUAWK_LINES).toHaveLength(380);
    expect(validateV1Content()).toEqual([]);
  });

  it("resolves models, capabilities, upgrades, copy, tickets, hunks, and Squawk lines across Acts 1-3", () => {
    expect(getModelDef("tab-complete")?.act).toBe(1);
    expect(getModelDef("quill-swarm")?.act).toBe(3);
    expect(getModelDef("missing")).toBeUndefined();

    expect(getModelCapabilities("tab-complete").autoPrompts).toBe(false);
    expect(getModelCapabilities("quill-agent").autoPrompts).toBe(true);
    expect(getModelCapabilities("quill-swarm").maxSwarmLanes).toBe(8);

    expect(getUpgradeDef("context_boost")?.act).toBe(1);
    expect(getUpgradeDef("swarm_lanes")?.act).toBe(3);
    expect(getUpgradeDef("missing")).toBeUndefined();
    expect(getUpgradeCopy("swarm_lanes")?.name).toBe("Swarm Lanes");
    expect(getUpgradeCopy("missing")).toBeUndefined();

    expect(getTicketsForAct(1)).toHaveLength(24);
    expect(getTicketsForAct(2)).toHaveLength(24);
    expect(getTicketsForAct(3)).toHaveLength(24);
    expect(getStoryTicketsForAct(1)).toHaveLength(20);
    expect(getStoryTicketsForAct(2)).toHaveLength(20);
    expect(getStoryTicketsForAct(3)).toHaveLength(20);

    expect(getHunkTemplatesForAct(1)).toHaveLength(40);
    expect(getHunkTemplatesForAct(2)).toHaveLength(56);
    expect(getHunkTemplatesForAct(3)).toHaveLength(56);

    expect(getTicketDef("t-01-blue-button").act).toBe(1);
    expect(getTicketDef("t2-01-ai-summary-button").act).toBe(2);
    expect(getTicketDef("t3-20-the-pr").act).toBe(3);
    const act2Filler = makeFillerTicketId(5, 2);
    const act3Bug = makeBugTicketId(3, 3);
    expect(getTicketDef(act2Filler).act).toBe(2);
    expect(getTicketDef(act3Bug).act).toBe(3);
    expect(() => getTicketDef("unknown-ticket")).toThrow("Unknown ticket ID");

    expect(getSquawkLineDef("sq-act1-welcome-general")?.act).toBe(1);
    expect(getSquawkLineDef("sq-end-v2-hook-priya")?.act).toBe(3);
    expect(getSquawkLineDef("missing-line")).toBeUndefined();
  });

  it("reports missing V1 completeness counts and broken boss, perk, and ending references", () => {
    const errors = validateContentCatalog(
      {
        models: ALL_MODELS,
        bugs: BUG_TYPE_LIST,
        upgrades: ALL_UPGRADES,
        upgradeCopy: ALL_UPGRADE_COPY,
        milestones: ACT1_MILESTONES,
        milestoneCopy: ACT1_MILESTONE_COPY,
        tickets: ALL_TICKETS.slice(0, 1),
        hunkTemplates: ALL_HUNK_TEMPLATES.slice(0, 2),
        squawkLines: [],
        characters: CHARACTERS,
        coreTuning: CORE_TUNING,
        eventsTuning: EVENTS_TUNING,
        bosses: [
          {
            ...ACT_BOSSES[0],
            triggerTicketId: "missing-ticket",
            warningLineId: "missing-line",
          },
        ],
        jobHopPerks: [
          {
            ...JOB_HOP_PERKS[1],
            effect: { kind: "starting_upgrade", upgradeId: "missing-upgrade" },
          },
          {
            ...JOB_HOP_PERKS[2],
            effect: { kind: "starting_model", modelId: "missing-model" },
          },
        ],
        achievements: [],
        endings: [
          {
            ...GAME_ENDINGS[0],
            epilogueLineIds: ["missing-epilogue"],
            v2HookLineId: "missing-hook",
          },
        ],
      },
      { requireV1Completeness: true },
    );

    for (const fragment of [
      "Act 1 requires >= 20",
      "V1 requires >= 150 hunk templates",
      "V1 requires 6 Act bosses",
      "references unknown ticket",
      "references unknown warning line",
      "V1 requires 3 job-hop perks",
      "references unknown upgrade",
      "references unknown model",
      "V1 requires >= 30 achievements",
      "V1 requires 2 endings",
      "references unknown epilogue line",
      "references unknown v2HookLineId",
    ]) {
      expect(errors.some((e) => e.includes(fragment))).toBe(true);
    }
  });
});
