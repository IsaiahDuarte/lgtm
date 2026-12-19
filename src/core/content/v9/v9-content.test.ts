import { describe, expect, it } from "vitest";
import { ACT_BOSSES, ENDLESS_BOSSES, getActBoss, getEndlessBoss } from "../act23/bosses-endings";
import {
  ACT3_FILLER_TICKETS,
  ENDLESS_MATRIX_TICKETS,
  ENDLESS_TICKET_DOMAINS,
  ENDLESS_TICKET_TEMPLATES,
  getEndlessFillerPool,
} from "../act23/tickets-act3-filler";
import { checkBrandText, validateCoreBrandCopy } from "../brand-guard";
import { BUG_TYPE_LIST, BUG_TYPES } from "../bugs";
import { ALL_UPGRADE_COPY, getUpgradeDef } from "../catalog";
import { EVENTS_TUNING } from "../events";
import { V6_TUNING } from "../v6/tuning-v6";
import {
  AGENT_ROLE_LIST,
  AGENT_ROLES,
  DEFAULT_PLAYBOOK_BY_RISK,
  ENDLESS_OKRS,
  getAgentRoleDef,
  getEndlessOkr,
  getPlaybookDef,
  getPostmortemDraftPerk,
  getTeachRuleById,
  getTeachRuleForBug,
  getTicketRiskClassDef,
  getTierRoleProfile,
  getTierRoleProfileByModelId,
  ORG_SEAT_BLUEPRINTS,
  PLAYBOOK_LIST,
  PLAYBOOKS,
  POSTMORTEM_DRAFT_PERKS,
  PRIYA_CAUGHT_YOUR_BUG_COPY,
  PRIYA_TRUST_MILESTONES,
  TEACH_RULE_LIST,
  TEACH_RULES,
  TICKET_RISK_CLASS_LIST,
  TIER_ROLE_PROFILE_LIST,
  TIER_ROLE_PROFILES,
} from "./index";

describe("V9 content: agent roles, tier profiles, and playbooks", () => {
  it("defines all 5 agent roles, all 5 Teraflop tier profiles, and Era 2/3 seat blueprints", () => {
    expect(AGENT_ROLE_LIST.map((r) => r.id)).toEqual([
      "coder",
      "reviewer",
      "fixer",
      "planner",
      "release",
    ]);
    for (const role of AGENT_ROLE_LIST) {
      expect(getAgentRoleDef(role.id)).toBe(role);
      expect(role.tokenShareWeight).toBeGreaterThan(0);
    }

    expect(TIER_ROLE_PROFILE_LIST).toHaveLength(5);
    expect(TIER_ROLE_PROFILES.fast.reviewerCatchRate).toBeCloseTo(0.6);
    expect(TIER_ROLE_PROFILES.fast.reviewerSycophantLines).toContain("Great catch! LGTM");
    expect(TIER_ROLE_PROFILES.workhorse.coderWanderChance).toBeGreaterThan(0.05);
    expect(TIER_ROLE_PROFILES.heavy.reviewerCatchRate).toBeGreaterThanOrEqual(0.9);
    expect(TIER_ROLE_PROFILES.heavy.tokenCostPerAction).toBeGreaterThan(
      TIER_ROLE_PROFILES.fast.tokenCostPerAction,
    );
    expect(TIER_ROLE_PROFILES.flagship.plannerFanOutLanes).toBeGreaterThanOrEqual(4);
    expect(TIER_ROLE_PROFILES.flagship.reviewerDisagreementChance).toBeGreaterThan(0.15);

    for (const profile of TIER_ROLE_PROFILE_LIST) {
      expect(getTierRoleProfile(profile.tier)).toBe(profile);
      expect(getTierRoleProfileByModelId(profile.modelId)).toBe(profile);
      expect(profile.reviewerCatchRate).toBeGreaterThan(0);
      expect(profile.reviewerCatchRate).toBeLessThanOrEqual(1);
      expect(profile.fixerHotfixNewBugChance).toBeGreaterThanOrEqual(0);
      expect(profile.fixerHotfixNewBugChance).toBeLessThanOrEqual(1);
      expect(profile.reviewerSycophantLines.length).toBeGreaterThan(0);
      expect(profile.reviewerFlagLines.length).toBeGreaterThan(0);
    }
    expect(getTierRoleProfileByModelId("unknown-model")).toBe(TIER_ROLE_PROFILES.starter);

    expect(ORG_SEAT_BLUEPRINTS).toHaveLength(8);
    expect(ORG_SEAT_BLUEPRINTS.filter((s) => s.unlockAct === 2)).toHaveLength(2);
    expect(ORG_SEAT_BLUEPRINTS.filter((s) => s.unlockAct === 3)).toHaveLength(6);
    for (const seat of ORG_SEAT_BLUEPRINTS) {
      expect(AGENT_ROLES[seat.defaultRole]).toBeDefined();
    }
  });

  it("defines 4 playbooks and 4 ticket risk classes with valid default routing mappings", () => {
    expect(PLAYBOOK_LIST.map((p) => p.id)).toEqual(["ship_it", "two_key", "fan_out", "gatekeeper"]);
    expect(TICKET_RISK_CLASS_LIST.map((r) => r.id)).toEqual([
      "boilerplate",
      "feature",
      "risky",
      "migration",
    ]);
    for (const pb of PLAYBOOK_LIST) {
      expect(getPlaybookDef(pb.id)).toBe(pb);
      expect(pb.speedMult).toBeGreaterThan(0);
      expect(pb.tokenCostMult).toBeGreaterThan(0);
    }
    for (const rc of TICKET_RISK_CLASS_LIST) {
      expect(getTicketRiskClassDef(rc.id)).toBe(rc);
      expect(PLAYBOOKS[DEFAULT_PLAYBOOK_BY_RISK[rc.id]]).toBeDefined();
      expect(rc.matchTags.length).toBeGreaterThan(0);
    }
    expect(PLAYBOOKS.two_key.requiredReviewers).toBe(2);
    expect(PLAYBOOKS.gatekeeper.escalatesRiskyToPlayer).toBe(true);
    expect(PLAYBOOKS.fan_out.parallelFanOutBonus).toBeGreaterThan(0);
  });
});

describe("V9 content: Teach-the-Bot, Priya trust, Endless OKRs, bosses, fillers & upgrades", () => {
  it("aligns all 10 bug types with mechanical (3) / semantic (5) thresholds and Teach-the-Bot rules", () => {
    expect(TEACH_RULE_LIST).toHaveLength(BUG_TYPE_LIST.length);
    for (const bug of BUG_TYPE_LIST) {
      const expectedThreshold = bug.category === "mechanical" ? 3 : 5;
      expect(bug.teachThreshold).toBe(expectedThreshold);
      const rule = getTeachRuleForBug(bug.bugType);
      expect(rule).toBe(TEACH_RULES[bug.bugType]);
      expect(rule.id).toBe(bug.teachRuleId);
      expect(rule.threshold).toBe(bug.teachThreshold);
      expect(getTeachRuleById(rule.id)).toBe(rule);
      expect(PRIYA_CAUGHT_YOUR_BUG_COPY.linesByBugType[bug.bugType]).toContain(
        PRIYA_CAUGHT_YOUR_BUG_COPY.headline,
      );
    }
    expect(getTeachRuleById("missing_rule")).toBeUndefined();
    expect(BUG_TYPES.missing_await.category).toBe("mechanical");
    expect(BUG_TYPES.off_by_one.category).toBe("semantic");
    expect(PRIYA_TRUST_MILESTONES.some((m) => m.unlockKey === "skip_boilerplate")).toBe(true);
  });

  it("exposes 5 Endless OKRs, 9 Postmortem draft perks across 3 categories, 3 Endless bosses, and >=16 Endless fillers", () => {
    expect(ENDLESS_OKRS).toHaveLength(5);
    expect(new Set(ENDLESS_OKRS.map((o) => o.id)).size).toBe(5);
    for (const okr of ENDLESS_OKRS) {
      expect(getEndlessOkr(okr.id)).toBe(okr);
      expect(PLAYBOOKS[okr.recommendedPlaybook]).toBeDefined();
      expect(okr.durationSec).toBeGreaterThan(0);
    }
    expect(getEndlessOkr("unknown_okr")).toBeUndefined();

    expect(POSTMORTEM_DRAFT_PERKS.length).toBeGreaterThanOrEqual(9);
    expect(new Set(POSTMORTEM_DRAFT_PERKS.map((p) => p.category))).toEqual(
      new Set(["lint_rule", "playbook_mod", "seat_perk"]),
    );
    for (const perk of POSTMORTEM_DRAFT_PERKS) {
      expect(getPostmortemDraftPerk(perk.id)).toBe(perk);
      expect(perk.maxStacks).toBeGreaterThanOrEqual(1);
    }
    expect(getPostmortemDraftPerk("unknown_perk")).toBeUndefined();

    const thePr = ACT_BOSSES.find((b) => b.id === "act3_the_pr");
    expect(thePr?.endlessRepeatable).toBe(false);
    expect(ENDLESS_BOSSES.map((b) => b.id)).toEqual([
      "endless_soc2_audit",
      "endless_the_rewrite",
      "endless_agent_deleted_prod",
    ]);
    for (const boss of ENDLESS_BOSSES) {
      expect(boss.endlessRepeatable).toBe(true);
      expect(getEndlessBoss(boss.id)).toBe(boss);
      expect(getActBoss(boss.id)).toBe(boss);
    }
    expect(getEndlessBoss("unknown")).toBeUndefined();

    expect(ENDLESS_TICKET_TEMPLATES.length * ENDLESS_TICKET_DOMAINS.length).toBeGreaterThanOrEqual(
      16,
    );
    expect(ENDLESS_MATRIX_TICKETS).toHaveLength(16);
    expect(new Set(ENDLESS_MATRIX_TICKETS.map((t) => t.title)).size).toBe(16);
    expect(getEndlessFillerPool().length).toBeGreaterThanOrEqual(16);
    expect(getEndlessFillerPool("migration").length).toBeGreaterThanOrEqual(4);
    expect(ACT3_FILLER_TICKETS.filter((t) => t.isBugTicket === true)).toHaveLength(2);
  });

  it("configures V9 Act 1 automation, Endless sinks, scriptedFirstIncident, and passes brand-guard cleanly", () => {
    expect(getUpgradeDef("prompt_latch")?.baseCost).toBe(40);
    expect(getUpgradeDef("prompt_latch")?.unlockAfterTickets).toBe(4);
    expect(getUpgradeDef("auto_commit")?.baseCost).toBe(60);
    expect(getUpgradeDef("pair_agent_lite")?.effectPerLevel).toBeCloseTo(0.18);
    expect(ALL_UPGRADE_COPY["skim_accuracy"]?.effectText).toContain("Batch Skim");
    expect(getUpgradeDef("extra_org_seat")?.act).toBe(3);
    expect(getUpgradeDef("fine_tune_reviewer")?.act).toBe(3);
    expect(getUpgradeDef("squad_unlock")?.act).toBe(3);

    expect(EVENTS_TUNING.scriptedFirstIncident.triggerAtTickets).toBe(12);
    expect(EVENTS_TUNING.scriptedFirstIncident.triggerOnFirstEscapedBug).toBe(true);
    expect(V6_TUNING.batchSkim.holdDurationSec).toBe(1.2);
    expect(V6_TUNING.batchSkim.baseAccuracy).toBeCloseTo(0.6);
    expect(V6_TUNING.batchSkim.maxAccuracy).toBeCloseTo(0.9);

    expect(validateCoreBrandCopy()).toEqual([]);
    const manualErrors: string[] = [];
    for (const okr of ENDLESS_OKRS) {
      checkBrandText(okr.id, okr.danaPitch, manualErrors);
    }
    expect(manualErrors).toEqual([]);
  });
});
