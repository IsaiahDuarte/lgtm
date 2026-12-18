import { describe, expect, it } from "vitest";
import { getActBoss } from "../content/act23/bosses-endings";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import { parseSave, serializeSave } from "../save/save-codec";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { step } from "../step";
import { seconds } from "../units";
import { startBoss } from "./bosses";

describe("Phase 4 The Audit secret-spotting boss round", () => {
  it("generates deterministic secretLines, scrubs secrets via BossTapLine, penalizes clean taps, and wins", () => {
    const base = createInitialState(81);
    const auditDef = getActBoss("act2_the_audit");
    expect(auditDef).toBeDefined();
    if (auditDef === undefined) return;

    const act2: GameState = {
      ...base,
      clock: { ...base.clock, act: 2, careerLevel: "mid" },
      sprint: { ...base.sprint, activeTicketId: "t2-10-the-audit" },
    };
    const started = startBoss(act2, auditDef);
    const boss = started.state.boss;
    expect(boss?.secretLines).toBeDefined();
    if (boss?.secretLines === undefined) return;

    const secrets = boss.secretLines.filter((l) => l.isSecret);
    const clean = boss.secretLines.filter((l) => !l.isSecret);
    expect(secrets).toHaveLength(boss.target);
    expect(clean.length).toBeGreaterThanOrEqual(7);
    expect(secrets.every((l) => (l.secretLabel?.length ?? 0) > 0)).toBe(true);

    // Round-trip save with active secretLines
    const parsed = parseSave(serializeSave(started.state, 1_700_000_000));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.state.boss?.secretLines).toEqual(boss.secretLines);
    }

    // Tapping a clean config line applies penalty and emits BossLineMiss
    const firstClean = clean[0];
    expect(firstClean).toBeDefined();
    let current = started.state;
    if (firstClean !== undefined) {
      const missed = step(current, { type: "BossTapLine", lineIndex: firstClean.index });
      current = missed.state;
      expect(missed.events).toContainEqual({
        type: "BossLineMiss",
        bossId: "act2_the_audit",
        lineIndex: firstClean.index,
        penaltySec: ACT23_TUNING.boss.auditWrongTapPenaltySec,
      });
      expect(current.boss?.remainingSec).toBe(
        seconds(boss.remainingSec - ACT23_TUNING.boss.auditWrongTapPenaltySec),
      );
    }

    // Scrubbing every secret line wins the boss and emits BossSecretScrubbed + BossCompleted
    let victoryFound = false;
    for (const secretLine of secrets) {
      const res = step(current, { type: "BossTapLine", lineIndex: secretLine.index });
      expect(
        res.events.some(
          (e) =>
            e.type === "BossSecretScrubbed" &&
            e.lineIndex === secretLine.index &&
            e.secretLabel === secretLine.secretLabel,
        ),
      ).toBe(true);
      current = res.state;
      if (res.events.some((e) => e.type === "BossCompleted" && e.victory)) {
        victoryFound = true;
      }
    }

    expect(victoryFound).toBe(true);
    expect(current.boss).toBeNull();
    expect(current.defeatedBossIds).toContain("act2_the_audit");
  });

  it("rejects invalid BossTapLine commands and expires boss if miss penalty depletes remainingSec", () => {
    const base = createInitialState(82);
    expect(step(base, { type: "BossTapLine", lineIndex: 0 }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "BossTapLine",
      reason: "not_found",
    });

    const auditDef = getActBoss("act2_the_audit");
    const demoDef = getActBoss("act1_quarter_end_demo");
    if (auditDef === undefined || demoDef === undefined) return;

    const nonAudit = startBoss(base, demoDef).state;
    expect(step(nonAudit, { type: "BossTapLine", lineIndex: 0 }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "BossTapLine",
      reason: "invalid_stage",
    });

    const audit = startBoss(base, auditDef).state;
    expect(step(audit, { type: "BossTapLine", lineIndex: 999 }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "BossTapLine",
      reason: "not_found",
    });

    const cleanIdx = audit.boss?.secretLines?.find((l) => !l.isSecret)?.index ?? 0;
    const lowTimer: GameState = {
      ...audit,
      boss: audit.boss !== null ? { ...audit.boss, remainingSec: seconds(1) } : null,
    };
    const expired = step(lowTimer, { type: "BossTapLine", lineIndex: cleanIdx });
    expect(expired.events.some((e) => e.type === "BossLineMiss")).toBe(true);
    expect(expired.events.some((e) => e.type === "BossCompleted" && !e.victory)).toBe(true);
    expect(expired.state.boss).toBeNull();
  });
});
