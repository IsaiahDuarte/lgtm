import { PROMPT_STANCES } from "../content/v6/prompt-stances";
import { V6_STICKERS } from "../content/v6/stickers";
import { FRONT_PAGE_ROASTS, SURGE_COPY } from "../content/v6/surges";
import { V6_TUNING } from "../content/v6/tuning-v6";
import { effectiveComboMultiplier } from "../formulas";
import {
  effectiveDebtSpeedMultiplier,
  effectiveRewriteThroughputMultiplier,
  stickerBonus,
  vibeCheckOdds,
} from "../formulas-v6";
import { getTicketDef } from "../progression/tickets";
import type { GameState } from "../state";
import { canStartAutopilot } from "../v6/autopilot";
import { canStartRewrite } from "../v6/rewrite";
import { isRiskPolicyUnlocked } from "../v6/risk-policy";
import { isStanceUnlocked } from "../v6/stance";
import { canAccrueTechDebt } from "../v6/tech-debt";
import { canVibeCheckPr, isVibeCheckUnlocked } from "../v6/vibe-check";
import type {
  AutopilotView,
  ComboTier,
  ComboView,
  EraKind,
  EraStateView,
  QuirkCuesView,
  RewriteView,
  RiskPolicyOption,
  RiskPolicyView,
  StanceView,
  StickerShelfItem,
  StickersView,
  SurgeView,
  TechDebtView,
  VibeCheckView,
  VibeOfferView,
} from "./v6-selector-types";

export type * from "./v6-selector-types";
export { getOrgLanesSnapshot } from "./swarm-selectors";
export type { OrgLaneSnapshot, OrgLaneStatus } from "./swarm-selectors";

const RISK_POLICY_OPTIONS: readonly RiskPolicyOption[] = [
  { policy: "careful", label: "Careful", sub: "slow · safe auto-review" },
  { policy: "balanced", label: "Balanced", sub: "default mix" },
  { policy: "yolo", label: "YOLO", sub: "fast · bugs slip" },
];

function comboTierFor(mult: number): ComboTier {
  if (mult >= 5) return 5;
  if (mult >= 3) return 3;
  if (mult >= 1.5) return 1;
  return 0;
}

function debtToneFor(level01: number): "calm" | "warn" | "danger" {
  if (level01 >= V6_TUNING.techDebt.dangerThreshold) return "danger";
  if (level01 >= V6_TUNING.techDebt.warnThreshold) return "warn";
  return "calm";
}

function eraKindFor(state: GameState, isFinale: boolean): EraKind {
  if (isFinale) return "finale";
  if (state.clock.act === 3) return "org";
  if (state.clock.act === 2) return "foreman";
  return "junior";
}

/** Read-only Ship Streak combo meter snapshot (driven by P0 `editor.comboCount`). */
export function selectComboView(state: GameState): ComboView {
  const count = state.editor.comboCount;
  const mult = effectiveComboMultiplier(state);
  const tier = comboTierFor(mult);
  return {
    visible: count >= 2,
    count,
    mult,
    text: `x${mult.toFixed(1)}`,
    tier,
    fill01: Math.min(1, Math.max(0, (mult - 1) / 4)),
    isHot: tier === 5,
    bestCombo: state.stats.bestCombo,
  };
}

/** Read-only Vibe Check offer, live odds, and reveal snapshot. */
export function selectVibeCheckView(state: GameState): VibeCheckView {
  const odds = vibeCheckOdds(state);
  const unlocked = isVibeCheckUnlocked(state);
  const eligiblePr = state.pipeline.pullRequests.find((pr) => canVibeCheckPr(state, pr));
  const offer: VibeOfferView | null =
    eligiblePr !== undefined
      ? {
          prId: eligiblePr.id,
          prNumber: getTicketDef(eligiblePr.ticketId).number,
          odds,
          payoutMult: V6_TUNING.vibeCheck.winCashMult,
        }
      : null;
  return {
    unlocked,
    offer,
    pending: state.v6.vibe.pending,
    odds,
    winStreak: state.v6.vibe.winStreak,
    lastOutcome: state.v6.vibe.lastOutcome,
    lastCaption: state.v6.vibe.lastCaption,
    lastPrId: state.v6.vibe.lastPrId,
  };
}

function buildFrontPageAutoscale(
  state: GameState,
  active: NonNullable<GameState["v6"]["surge"]["active"]>,
): SurgeView["autoscale"] {
  const share = V6_TUNING.surges.frontPageAutoscaleShares[active.autoscaleLevel];
  const cooldownOk =
    active.lastAutoscaleAtSec === null ||
    state.clock.elapsedSec - active.lastAutoscaleAtSec >=
      V6_TUNING.surges.frontPageAutoscaleCooldownSec;
  return {
    level: active.autoscaleLevel,
    max: 3,
    capturePct: Math.round(share * 100),
    canTap: active.autoscaleLevel < 3 && cooldownOk,
    label: active.autoscaleLevel < 3 ? `Scale x${String(active.autoscaleLevel + 1)}` : "Maxed",
  };
}

/** Read-only Viral Surge banner snapshot (`null` when no timed surge is active). */
export function selectSurgeView(state: GameState): SurgeView | null {
  const active = state.v6.surge.active;
  if (active === null) return null;
  const roast = FRONT_PAGE_ROASTS[active.roastSeq % FRONT_PAGE_ROASTS.length] ?? {
    handle: "hn_reader",
    text: "Could have built this in a weekend.",
  };
  const ratioVal = active.durationSec > 0 ? active.remainingSec / active.durationSec : 0;
  const isFrontPage = active.kind === "front_page";
  return {
    surgeId: active.id,
    kind: active.kind,
    title: isFrontPage ? SURGE_COPY.frontPage.title : SURGE_COPY.influencerBug.title,
    sub: isFrontPage ? SURGE_COPY.frontPage.sub : SURGE_COPY.influencerBug.sub,
    ratio: Math.min(1, Math.max(0, ratioVal)),
    remainingSec: active.remainingSec,
    durationSec: active.durationSec,
    roast,
    autoscale: isFrontPage ? buildFrontPageAutoscale(state, active) : null,
    choice: isFrontPage
      ? null
      : {
          pending: active.choice === null,
          leanIn: SURGE_COPY.influencerBug.leanInLabel,
          patch: SURGE_COPY.influencerBug.patchLabel,
        },
    usersGained: active.usersGained,
    dollarsGained: active.dollarsGained,
  };
}

/** Read-only Prompt Strategy Cards snapshot. */
export function selectStanceView(state: GameState): StanceView {
  return {
    unlocked: isStanceUnlocked(state),
    current: state.v6.stance,
    options: PROMPT_STANCES,
    tokensFull: state.currencies.tokens >= state.currencies.tokenCap,
  };
}

/** Read-only Tech Debt meter & Rewrite stack snapshot. */
export function selectTechDebtView(state: GameState): TechDebtView {
  const level01 = state.v6.debt.level01;
  const pct = Math.round(level01 * 100);
  const cfg = V6_TUNING.techDebt;
  return {
    visible: canAccrueTechDebt(state),
    level01,
    pct,
    pctText: `${String(pct)}%`,
    tone: debtToneFor(level01),
    canRewrite: canStartRewrite(state),
    rewriteStacks: state.v6.debt.rewriteStacks,
    throughputMult: effectiveRewriteThroughputMultiplier(state),
    speedMult: effectiveDebtSpeedMultiplier(state),
    speedTaxPct: Math.round(cfg.maxSpeedTax * level01 * 100),
  };
}

/** Read-only active "The Rewrite" 30s minigame snapshot (`null` when inactive). */
export function selectRewriteView(state: GameState): RewriteView | null {
  const rw = state.v6.rewrite;
  if (rw === null) return null;
  return {
    remainingSec: rw.remainingSec,
    durationSec: rw.durationSec,
    ratio: rw.durationSec > 0 ? Math.min(1, Math.max(0, rw.remainingSec / rw.durationSec)) : 0,
    blocks: rw.blocks,
    smashed: rw.smashed,
    target: rw.target,
  };
}

/** Read-only Laptop Stickers shelf & aggregated passive boosts snapshot. */
export function selectStickersView(state: GameState): StickersView {
  const ownedSet = new Set(state.v6.stickers.owned);
  const unseenSet = new Set(state.v6.stickers.unseen);
  const items: StickerShelfItem[] = V6_STICKERS.map((def) => ({
    id: def.id,
    name: def.name,
    iconId: def.iconId,
    rarity: def.rarity,
    owned: ownedSet.has(def.id),
    unseen: unseenSet.has(def.id),
    passiveText: def.passiveText,
    hint: def.hint,
    flavor: def.flavor,
  }));
  return {
    visible: state.v6.stickers.owned.length > 0,
    ownedCount: state.v6.stickers.owned.length,
    totalCount: V6_STICKERS.length,
    unseenCount: state.v6.stickers.unseen.length,
    items,
    cashBonusPct: Math.round(stickerBonus(state, "cashPct") * 100),
    critBonusPp: Math.round(stickerBonus(state, "critPp") * 100),
    speedBonusPct: Math.round(stickerBonus(state, "speedPct") * 100),
    xpBonusPct: Math.round(stickerBonus(state, "xpPct") * 100),
  };
}

/** Read-only Late-Act-2 60s Autopilot snapshot. */
export function selectAutopilotView(state: GameState): AutopilotView {
  const ap = state.v6.autopilot;
  return {
    phase: ap.phase,
    remainingSec: ap.remainingSec,
    durationSec: ap.durationSec,
    ratio: ap.durationSec > 0 ? Math.min(1, Math.max(0, ap.remainingSec / ap.durationSec)) : 0,
    ticketsShipped: ap.ticketsShipped,
    dollarsEarned: ap.dollarsEarned,
    bugsShipped: ap.bugsShipped,
    canStart: canStartAutopilot(state),
    isRunning: ap.phase === "running",
    lastOutcome: ap.lastOutcome,
  };
}

/** Read-only Act 3 Swarm Risk Policy snapshot. */
export function selectRiskPolicyView(state: GameState): RiskPolicyView {
  return {
    unlocked: isRiskPolicyUnlocked(state),
    current: state.v6.riskPolicy,
    options: RISK_POLICY_OPTIONS,
  };
}

/** Read-only Model Quirks cues snapshot (crit prime, thinking bubble, Merge Lord, Necromancer). */
export function selectQuirkCuesView(state: GameState): QuirkCuesView {
  const q = state.v6.quirks;
  return {
    critPrimed: q.critPrimed,
    thinkingBubbleActive: state.thinkingBubbleText !== null,
    mergeLordChain: q.mergeLordChain,
    mergeLordTarget: V6_TUNING.quirks.mergeLordTargetChain,
    mergeLordActive: q.mergeLordRemainingSec > 0,
    mergeLordRemainingSec: q.mergeLordRemainingSec,
    necromancerCount: q.necromancerCount,
  };
}

/** Read-only Three-Era Morph state (`junior` / `foreman` / `org` / `finale`). */
export function selectEraState(state: GameState): EraStateView {
  const isFinale =
    state.boss?.minigameKind === "the_pr_finale" ||
    (state.ending !== null && !state.ending.endlessActive);
  return {
    era: eraKindFor(state, isFinale),
    act: state.clock.act,
    careerLevel: state.clock.careerLevel,
    isFinale,
  };
}
