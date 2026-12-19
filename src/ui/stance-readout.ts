/**
 * Pure Agent Stance readout formatter derived directly from `V6_TUNING.stances` and
 * `V6_TUNING.riskPolicy` so UI copy never drifts from live balance numbers.
 */
import { V6_TUNING } from "../core/content/v6/tuning-v6";
import type { PromptStance } from "../core/state";

export interface StanceReadout {
  readonly sub: string;
  readonly gain: string;
  readonly cost: string;
}

const MINUS = "\u2212";
const TIMES = "\u00d7";

function signedPct(deltaRatio: number): string {
  const pct = Math.round(deltaRatio * 100);
  if (pct < 0) return `${MINUS}${String(Math.abs(pct))}%`;
  return `+${String(pct)}%`;
}

function swarmText(stance: PromptStance): { readonly text: string; readonly isGain: boolean } {
  const policyKey = stance === "standard" || stance === "ultra" ? "balanced" : stance;
  const share = V6_TUNING.riskPolicy[policyKey].autoReviewShare;
  if (share <= 0) return { text: "no Swarm review", isGain: false };
  const pct = Math.round(share * 100);
  return { text: `Swarm reviews ${String(pct)}%`, isGain: share >= 1 };
}

function appendSwarm(parts: string[], isAct3: boolean, stance: PromptStance, wantGain: boolean) {
  if (!isAct3) return;
  const swarm = swarmText(stance);
  if (swarm.isGain === wantGain) parts.push(swarm.text);
}

function standardReadout(isAct3: boolean): StanceReadout {
  const cost = [`1${TIMES} tokens`];
  appendSwarm(cost, isAct3, "standard", false);
  return {
    sub: "baseline",
    gain: "Baseline · no modifiers",
    cost: cost.join(" · "),
  };
}

function carefulReadout(isAct3: boolean): StanceReadout {
  const cfg = V6_TUNING.stances.careful;
  const bugs = `${signedPct(cfg.bugChanceMult - 1)} bugs`;
  const speed = `${signedPct(1 / cfg.streamDurationMult - 1)} speed`;
  const gain = [bugs];
  appendSwarm(gain, isAct3, "careful", true);
  return { sub: bugs, gain: gain.join(" · "), cost: speed };
}

function ultraReadout(isAct3: boolean): StanceReadout {
  const cfg = V6_TUNING.stances.ultra;
  const crit = `${signedPct(cfg.critChanceBonus)} crit`;
  const gain = [`+${String(cfg.hunkCreditBonus)} credit/hunk`, crit];
  const cost = [`${String(cfg.tokenCostMult)}${TIMES} tokens`];
  appendSwarm(cost, isAct3, "ultra", false);
  return { sub: crit, gain: gain.join(" · "), cost: cost.join(" · ") };
}

function yoloReadout(isAct3: boolean): StanceReadout {
  const cfg = V6_TUNING.stances.yolo;
  const pay = `${signedPct(cfg.bountyMult - 1)} pay`;
  const speed = `${signedPct(1 / cfg.streamDurationMult - 1)} speed`;
  const bugs = `${signedPct(cfg.bugChanceMult - 1)} bugs`;
  const cost = [bugs];
  if (cfg.debtPerAccept > 0) cost.push("tech debt");
  appendSwarm(cost, isAct3, "yolo", false);
  return { sub: pay, gain: `${speed} · ${pay}`, cost: cost.join(" · ") };
}

/** Computes the headline button sub-line and fixed 2-line Gain/Cost readout from `V6_TUNING`. */
export function stanceReadout(stance: PromptStance, isAct3: boolean): StanceReadout {
  if (stance === "careful") return carefulReadout(isAct3);
  if (stance === "ultra") return ultraReadout(isAct3);
  if (stance === "yolo") return yoloReadout(isAct3);
  return standardReadout(isAct3);
}
