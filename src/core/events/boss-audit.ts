import { AUDIT_CLEAN_LINES, AUDIT_SECRET_LINES } from "../content/audit-secrets";
import { ACT23_TUNING } from "../content/act23/tuning-act23";
import type { ActiveBossState, BossSecretLine } from "../domain-types";
import { breakShipCombo } from "../editor/dopamine";
import type { DomainEvent } from "../events";
import { drawFrom } from "../rng";
import type { RngState } from "../rng";
import type { GameState } from "../state";
import { reject } from "../step-result";
import type { StepResult } from "../step-result";
import { seconds } from "../units";

function shuffleLines<T>(
  rngState: RngState,
  items: readonly T[],
): { readonly shuffled: readonly T[]; readonly rngState: RngState } {
  const out = [...items];
  let currentRng = rngState;
  for (let i = out.length - 1; i > 0; i -= 1) {
    const draw = drawFrom(currentRng, "events", (rng) => rng.nextInt(0, i));
    currentRng = draw.rngState;
    const j = draw.value;
    const atI = out[i];
    const atJ = out[j];
    if (atI !== undefined && atJ !== undefined) {
      out[i] = atJ;
      out[j] = atI;
    }
  }
  return { shuffled: out, rngState: currentRng };
}

/** Builds a deterministically shuffled set of hardcoded secrets and normal config lines for The Audit. */
export function buildAuditSecretLines(
  rngState: RngState,
  secretCount: number,
): { readonly lines: readonly BossSecretLine[]; readonly rngState: RngState } {
  const secretsShuffled = shuffleLines(rngState, AUDIT_SECRET_LINES);
  const cleanShuffled = shuffleLines(secretsShuffled.rngState, AUDIT_CLEAN_LINES);
  const count = Math.max(1, Math.min(AUDIT_SECRET_LINES.length, secretCount));
  const cleanCount = Math.min(AUDIT_CLEAN_LINES.length, ACT23_TUNING.boss.auditCleanLinesCount);

  const combined: readonly Omit<BossSecretLine, "index">[] = [
    ...secretsShuffled.shuffled.slice(0, count).map((item) => ({
      code: item.code,
      isSecret: true,
      scrubbed: false,
      secretLabel: item.secretLabel,
    })),
    ...cleanShuffled.shuffled.slice(0, cleanCount).map((code) => ({
      code,
      isSecret: false,
      scrubbed: false,
    })),
  ];

  const mixed = shuffleLines(cleanShuffled.rngState, combined);
  const lines: readonly BossSecretLine[] = mixed.shuffled.map((entry, index) => ({
    index,
    ...entry,
  }));
  return { lines, rngState: mixed.rngState };
}

/** Marks the first unscrubbed secret line scrubbed (used by backwards-compatible TriggerBossAction). */
export function scrubNextSecretLine(
  secretLines: readonly BossSecretLine[] | undefined,
): readonly BossSecretLine[] | undefined {
  if (secretLines === undefined) return undefined;
  let done = false;
  return secretLines.map((line) => {
    if (!done && line.isSecret && !line.scrubbed) {
      done = true;
      return { ...line, scrubbed: true };
    }
    return line;
  });
}

/** Result of evaluating a BossTapLine tap before victory/expiry handling in bosses.ts. */
export type AuditTapOutcome =
  | { readonly kind: "result"; readonly stepResult: StepResult }
  | { readonly kind: "victory"; readonly state: GameState; readonly events: readonly DomainEvent[] }
  | {
      readonly kind: "expired";
      readonly state: GameState;
      readonly active: ActiveBossState;
      readonly events: readonly DomainEvent[];
    };

function resolveAuditMiss(
  state: GameState,
  active: ActiveBossState,
  lineIndex: number,
): AuditTapOutcome {
  const penaltySec = ACT23_TUNING.boss.auditWrongTapPenaltySec;
  const remainingSec = seconds(Math.max(0, active.remainingSec - penaltySec));
  const missEvent: DomainEvent = {
    type: "BossLineMiss",
    bossId: active.bossId,
    lineIndex,
    penaltySec,
  };
  const nextBoss: ActiveBossState = { ...active, remainingSec };
  const broken = breakShipCombo({ ...state, boss: nextBoss });
  const events: readonly DomainEvent[] = [missEvent, ...broken.events];
  if (remainingSec <= 0) {
    return { kind: "expired", state: broken.state, active: nextBoss, events };
  }
  return { kind: "result", stepResult: { state: broken.state, events } };
}

function resolveAuditSecretHit(
  state: GameState,
  active: ActiveBossState,
  secretLines: readonly BossSecretLine[],
  targetLine: BossSecretLine,
  lineIndex: number,
): AuditTapOutcome {
  const updatedLines = secretLines.map((line, idx) =>
    idx === lineIndex ? { ...line, scrubbed: true } : line,
  );
  const nextProgress = active.progress + 1;
  const remainingSecrets = Math.max(0, active.target - nextProgress);
  const scrubEvent: DomainEvent = {
    type: "BossSecretScrubbed",
    bossId: active.bossId,
    lineIndex,
    secretLabel: targetLine.secretLabel ?? "Hardcoded Secret",
    remainingSecrets,
  };
  const nextStage = Math.min(
    active.totalStages,
    Math.floor((nextProgress / active.target) * active.totalStages) + 1,
  );
  const updatedBoss: ActiveBossState = {
    ...active,
    progress: nextProgress,
    stage: nextStage,
    secretLines: updatedLines,
  };
  const updatedState: GameState = { ...state, boss: updatedBoss };
  if (nextProgress >= active.target) {
    return { kind: "victory", state: updatedState, events: [scrubEvent] };
  }
  return { kind: "result", stepResult: { state: updatedState, events: [scrubEvent] } };
}

/** Evaluates tapping a code line during an audit_secret_hunt boss encounter. */
export function evaluateAuditBossTapLine(state: GameState, lineIndex: number): AuditTapOutcome {
  const active = state.boss;
  if (active === null) {
    return { kind: "result", stepResult: reject(state, "BossTapLine", "not_found") };
  }
  if (active.awaitFinaleChoice || active.secretLines === undefined) {
    return { kind: "result", stepResult: reject(state, "BossTapLine", "invalid_stage") };
  }
  const targetLine = active.secretLines[lineIndex];
  if (!Number.isInteger(lineIndex) || targetLine === undefined) {
    return { kind: "result", stepResult: reject(state, "BossTapLine", "not_found") };
  }
  if (targetLine.scrubbed) {
    return { kind: "result", stepResult: { state, events: [] } };
  }
  if (!targetLine.isSecret) {
    return resolveAuditMiss(state, active, lineIndex);
  }
  return resolveAuditSecretHit(state, active, active.secretLines, targetLine, lineIndex);
}
