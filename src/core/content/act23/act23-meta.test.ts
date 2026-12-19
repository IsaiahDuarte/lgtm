import { describe, expect, it } from "vitest";
import { CHARACTERS } from "../characters";
import { ACT1_SQUAWK_LINES } from "../dialogue";
import { ACT1_MODELS } from "../models";
import type { TicketDef } from "../schemas";
import { ACT1_TICKETS } from "../tickets";
import { ACT1_UPGRADES } from "../upgrades";
import { V1_ACHIEVEMENTS, getAchievement } from "./achievements";
import {
  ACT_BOSSES,
  GAME_ENDINGS,
  JOB_HOP_PERKS,
  getActBoss,
  getGameEnding,
  getJobHopPerk,
} from "./bosses-endings";
import { ACT23_UPGRADE_COPY, QUILL_REASONING_MONOLOGUES } from "./copy-act23";
import { ACT2_SQUAWK_LINES } from "./dialogue-act2";
import { ACT23_SQUAWK_LINES, getAct23SquawkLine } from "./dialogue-act23";
import { ACT3_SQUAWK_LINES } from "./dialogue-act3";
import { ENDINGS_SQUAWK_LINES } from "./dialogue-endings";
import { ACT23_MODELS, ACT23_MODEL_CAPABILITIES, getAct23Model } from "./models-act23";
import type { Act23UpgradeDef } from "./schemas-act23";
import { ACT2_TICKETS } from "./tickets-act2";
import { ACT3_TICKETS } from "./tickets-act3";
import { ACT23_UPGRADES, getAct23Upgrade } from "./upgrades-act23";
import { ACT23_PRACTICE_UPGRADES } from "./upgrades-act23-practices";
import { ACT23_SKILL_UPGRADES } from "./upgrades-act23-skills";
import { ACT23_TOOL_UPGRADES } from "./upgrades-act23-tools";

const PLACEHOLDER_REGEX = /\{\{([a-zA-Z0-9_]+)\}\}/g;
const SECRET_PATTERNS: readonly RegExp[] = [
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,})\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\bsk-[A-Za-z0-9]{24,}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];
const ALL_MODELS = [...ACT1_MODELS, ...ACT23_MODELS];
const ALL_TICKETS: readonly TicketDef[] = [...ACT1_TICKETS, ...ACT2_TICKETS, ...ACT3_TICKETS];
const ALL_UPGRADE_IDS = new Set<string>([
  ...ACT1_UPGRADES.map((u) => u.id),
  ...ACT23_UPGRADES.map((u) => u.id),
]);
const ALL_PREREQ_MAP = new Map<string, string | undefined>(
  [...ACT1_UPGRADES, ...ACT23_UPGRADES].map((u) => [u.id, u.prerequisiteId]),
);
const TOOL_IDS = new Set<string>(
  [...ACT1_UPGRADES, ...ACT23_UPGRADES].filter((u) => u.category === "tools").map((u) => u.id),
);

const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;
const extractVars = (text: string): readonly string[] =>
  Array.from(text.matchAll(PLACEHOLDER_REGEX), (m) => m[1] ?? "");

function hasPrereqCycle(startId: string): boolean {
  const seen = new Set<string>();
  let curr: string | undefined = startId;
  while (curr !== undefined) {
    if (seen.has(curr)) return true;
    seen.add(curr);
    curr = ALL_PREREQ_MAP.get(curr);
  }
  return false;
}

describe("Act 2-3 models and Teraflop tier capabilities", () => {
  it("completes the 5-tier V7 roster with unique ids, roles, and quirks", () => {
    expect(ACT23_MODELS).toHaveLength(3);
    expect(new Set(ALL_MODELS.map((m) => m.id)).size).toBe(5);
    expect(getAct23Model("unknown-model")).toBeUndefined();

    const [workhorse, heavy, flagship] = ACT23_MODELS;
    expect([workhorse.tier, heavy.tier, flagship.tier]).toEqual(["workhorse", "heavy", "flagship"]);
    expect([workhorse.quirk, heavy.quirk, flagship.quirk]).toEqual([
      "wanders",
      "overthinks",
      "conflicts",
    ]);
    expect(heavy.act).toBe(2);
    expect(heavy.bugChance).toBeLessThan(workhorse.bugChance);
    expect(flagship.act).toBe(3);
    const caps = ACT23_MODEL_CAPABILITIES;
    expect(caps["quill-agent"].autoPrompts).toBe(true);
    expect(caps["quill-3-reasoning"].showsThinkingBubble).toBe(true);
    expect(caps["quill-3-reasoning"].overthinkStallSec).toBe(0.5);
    expect([caps["quill-swarm"].baseSwarmLanes, caps["quill-swarm"].maxSwarmLanes]).toEqual([2, 8]);

    for (const model of ACT23_MODELS) {
      expect(getAct23Model(model.id)).toBe(model);
      expect(model.bugChance >= 0 && model.bugChance <= 1).toBe(true);
      expect(model.unlockCostDollars).toBeGreaterThan(0);
    }
  });
});

describe("Act 2-3 upgrades, prerequisites, and card copy", () => {
  it("keeps upgrade ids globally unique, DAG-valid, and job-hop safe", () => {
    expect(ACT23_UPGRADES).toHaveLength(
      ACT23_TOOL_UPGRADES.length + ACT23_SKILL_UPGRADES.length + ACT23_PRACTICE_UPGRADES.length,
    );
    expect(ALL_UPGRADE_IDS.size).toBe(ACT1_UPGRADES.length + ACT23_UPGRADES.length);
    expect(getAct23Upgrade("missing_upgrade")).toBeUndefined();

    for (const def of ACT23_UPGRADES satisfies readonly Act23UpgradeDef[]) {
      expect(getAct23Upgrade(def.id)).toBe(def);
      expect(def.baseCost > 0 && def.costGrowth >= 1 && def.maxLevel >= 1).toBe(true);
      expect(hasPrereqCycle(def.id)).toBe(false);
      if (def.prerequisiteId !== undefined) {
        expect(ALL_UPGRADE_IDS.has(def.prerequisiteId)).toBe(true);
        if (def.category === "skills") expect(TOOL_IDS.has(def.prerequisiteId)).toBe(false);
      }
      if (def.unlocksModelId !== undefined) {
        const model = getAct23Model(def.unlocksModelId);
        expect(model).toBeDefined();
        expect(def.baseCost).toBe(model?.unlockCostDollars);
      }
      if (def.effectKind === "unlock_toggle") expect(def.unlocksToggleKey).toBeDefined();
    }
  });

  it("enforces <= 2 word names, <= 6 word effects, {{effect}} parity, and Quill monologues", () => {
    for (const upgrade of ACT23_UPGRADES) {
      const copy = ACT23_UPGRADE_COPY[upgrade.id];
      expect(wordCount(copy.name)).toBeLessThanOrEqual(2);
      expect(wordCount(copy.effectText)).toBeLessThanOrEqual(6);
      expect(copy.flavorLine.trim().length).toBeGreaterThan(0);
      if (upgrade.maxLevel > 1) expect(copy.effectText).toContain("{{effect}}");
    }

    expect(new Set(QUILL_REASONING_MONOLOGUES.map((m) => m.id)).size).toBe(
      QUILL_REASONING_MONOLOGUES.length,
    );
    expect(QUILL_REASONING_MONOLOGUES.length).toBeGreaterThanOrEqual(10);
    for (const mono of QUILL_REASONING_MONOLOGUES) {
      expect(mono.text.trim().length).toBeGreaterThan(0);
      expect(mono.stallSec).toBeGreaterThan(0);
    }
  });
});

describe("V1 achievements, Act bosses, job-hop perks, and endings", () => {
  it("defines 30 unique V1 achievements including all canonical spec §11 ids", () => {
    expect(V1_ACHIEVEMENTS).toHaveLength(30);
    expect(new Set(V1_ACHIEVEMENTS.map((a) => a.id)).size).toBe(30);
    expect(getAchievement("nonexistent")).toBeUndefined();

    const required = [
      "works_on_my_machine",
      "friday_deployer",
      "read_the_diff",
      "zero_bug_sprint",
      "rm_rf_survivor",
      "eagle_eye_streak",
      "first_job_hop",
      "clean_sweep",
      "ten_thousand_files",
      "true_ending",
      "chaos_ending",
    ];
    expect(required.every((id) => getAchievement(id) !== undefined)).toBe(true);
    for (const ach of V1_ACHIEVEMENTS) {
      expect(getAchievement(ach.id)).toBe(ach);
      expect(ach.title.trim().length).toBeGreaterThan(0);
      expect(ach.description.trim().length).toBeGreaterThan(0);
      if (ach.condition.kind === "ending_reached") {
        expect(getGameEnding(ach.condition.endingId)).toBeDefined();
      }
    }
  });

  it("validates all 6 Act bosses, measured-power scaling, 3 job-hop perks, and both endings", () => {
    expect(ACT_BOSSES).toHaveLength(6);
    expect(new Set(ACT_BOSSES.map((b) => b.id)).size).toBe(6);
    expect(new Set(ACT_BOSSES.map((b) => b.guaranteedCollectibleId)).size).toBe(6);
    expect(getActBoss("unknown_boss")).toBeUndefined();

    const ticketMap = new Map(ALL_TICKETS.map((t) => [t.id, t]));
    for (const boss of ACT_BOSSES) {
      expect(getActBoss(boss.id)).toBe(boss);
      expect(ticketMap.get(boss.triggerTicketId)?.act).toBe(boss.act);
      expect(boss.powerScaling.excludeManualBursts).toBe(true);
      expect(boss.powerScaling.minTarget).toBeLessThanOrEqual(boss.powerScaling.maxTarget);
      expect(boss.powerScaling.targetMultiplier).toBeGreaterThan(0);
      expect(getAct23SquawkLine(boss.warningLineId)).toBeDefined();
    }

    expect(JOB_HOP_PERKS).toHaveLength(3);
    expect(getJobHopPerk("unknown_perk")).toBeUndefined();
    for (const perk of JOB_HOP_PERKS) {
      expect(getJobHopPerk(perk.id)).toBe(perk);
      const { effect } = perk;
      if (effect.kind === "starting_upgrade")
        expect(ALL_UPGRADE_IDS.has(effect.upgradeId)).toBe(true);
      if (effect.kind === "starting_model") {
        expect(ALL_MODELS.some((m) => m.id === effect.modelId)).toBe(true);
      }
    }

    expect(GAME_ENDINGS).toHaveLength(2);
    expect(getGameEnding("unknown_ending")).toBeUndefined();
    for (const ending of GAME_ENDINGS) {
      expect(getGameEnding(ending.id)).toBe(ending);
      expect([ending.unlocksEndless, ending.unlocksNewGamePlus]).toEqual([true, true]);
      for (const lineId of ending.epilogueLineIds) expect(getAct23SquawkLine(lineId)).toBeDefined();
      expect(getAct23SquawkLine(ending.v2HookLineId)).toBeDefined();
    }
  });
});

describe("Act 2-3 Squawk dialogue validation", () => {
  it("keeps 120-260 unique lines, valid vars/grawlix/refs, concise voice, and zero secrets", () => {
    expect(ACT23_SQUAWK_LINES).toHaveLength(
      ACT2_SQUAWK_LINES.length + ACT3_SQUAWK_LINES.length + ENDINGS_SQUAWK_LINES.length,
    );
    expect(ACT23_SQUAWK_LINES.length).toBeGreaterThanOrEqual(120);
    expect(ACT23_SQUAWK_LINES.length).toBeLessThanOrEqual(260);
    expect(getAct23SquawkLine("missing-line")).toBeUndefined();

    const act1Ids = new Set<string>(ACT1_SQUAWK_LINES.map((l) => l.id));
    const seen = new Set<string>();
    let shortLines = 0;

    for (const line of ACT23_SQUAWK_LINES) {
      expect(seen.has(line.id) || act1Ids.has(line.id)).toBe(false);
      seen.add(line.id);
      expect(getAct23SquawkLine(line.id)).toBe(line);
      expect(Object.hasOwn(CHARACTERS, line.sender)).toBe(true);

      const used = new Set([
        ...extractVars(line.maskedText),
        ...(line.uncensoredText !== undefined ? extractVars(line.uncensoredText) : []),
      ]);
      expect(used).toEqual(new Set(line.vars ?? []));

      if (line.uncensoredText !== undefined) {
        expect(line.maskedText).toContain("*");
        expect(line.uncensoredText).not.toBe(line.maskedText);
      }
      if (wordCount(line.maskedText) <= 12) shortLines += 1;

      if (line.trigger.kind === "model_drop") {
        expect(getAct23Model(line.trigger.modelId)).toBeDefined();
      } else if (line.trigger.kind === "boss_start" || line.trigger.kind === "boss_victory") {
        expect(getActBoss(line.trigger.bossId)).toBeDefined();
      } else if (line.trigger.kind === "job_hop_accepted" && line.trigger.perkId !== undefined) {
        expect(getJobHopPerk(line.trigger.perkId)).toBeDefined();
      } else if (line.trigger.kind === "ending_beat") {
        expect(getGameEnding(line.trigger.endingId)).toBeDefined();
      } else if (line.trigger.kind === "dm_decision") {
        expect(line.decision?.kind).toBe(line.trigger.decisionKind);
      }

      for (const pattern of SECRET_PATTERNS) {
        expect(pattern.test(line.maskedText)).toBe(false);
        if (line.uncensoredText !== undefined)
          expect(pattern.test(line.uncensoredText)).toBe(false);
      }
    }

    expect(shortLines / ACT23_SQUAWK_LINES.length).toBeGreaterThanOrEqual(0.85);
    const triggers = new Set(ACT23_SQUAWK_LINES.map((l) => l.trigger.kind));
    const requiredTriggers = [
      "ai_first_initiative",
      "layoffs_event",
      "oncall_3am",
      "priya_quits",
      "job_hop_offer",
      "job_hop_accepted",
      "theo_vibe_coding",
      "the_pr_opened",
      "ending_beat",
      "v2_hook",
      "offline_catchup",
    ] as const;
    expect(requiredTriggers.every((kind) => triggers.has(kind))).toBe(true);
  });
});
