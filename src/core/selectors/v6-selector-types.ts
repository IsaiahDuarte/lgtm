import type { PromptStanceDef } from "../content/v6/prompt-stances";
import type { StickerRarity } from "../content/v6/stickers";
import type { ActNumber, CareerLevel } from "../domain-types";
import type { VibeOddsBreakdown } from "../formulas-v6";
import type {
  AutopilotOutcome,
  AutopilotPhase,
  PromptStance,
  RewriteBlock,
  RiskPolicy,
  StickerId,
  VibeOutcome,
  VibeRoll,
} from "../state-v6";
import type { Dollars, Seconds, Users } from "../units";

export type ComboTier = 0 | 1 | 3 | 5;
export type EraKind = "junior" | "foreman" | "org" | "finale";

export interface ComboView {
  readonly visible: boolean;
  readonly count: number;
  readonly mult: number;
  readonly text: string;
  readonly tier: ComboTier;
  readonly fill01: number;
  readonly isHot: boolean;
  readonly bestCombo: number;
}

export interface VibeOfferView {
  readonly prId: string;
  readonly prNumber: number;
  readonly odds: VibeOddsBreakdown;
  readonly payoutMult: number;
}

export interface VibeCheckView {
  readonly unlocked: boolean;
  readonly offer: VibeOfferView | null;
  readonly pending: VibeRoll | null;
  readonly odds: VibeOddsBreakdown;
  readonly winStreak: number;
  readonly lastOutcome: VibeOutcome | null;
  readonly lastCaption: string | null;
  readonly lastPrId: string | null;
}

export interface SurgeView {
  readonly surgeId: string;
  readonly kind: "front_page" | "influencer_bug";
  readonly title: string;
  readonly sub: string;
  readonly ratio: number;
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly roast: { readonly text: string; readonly handle: string };
  readonly autoscale: {
    readonly level: number;
    readonly max: 3;
    readonly capturePct: number;
    readonly canTap: boolean;
    readonly label: string;
  } | null;
  readonly choice: {
    readonly pending: boolean;
    readonly leanIn: string;
    readonly patch: string;
  } | null;
  readonly usersGained: Users;
  readonly dollarsGained: Dollars;
}

export interface StanceView {
  readonly unlocked: boolean;
  readonly current: PromptStance;
  readonly options: readonly PromptStanceDef[];
  readonly tokensFull: boolean;
}

export interface TechDebtView {
  readonly visible: boolean;
  readonly level01: number;
  readonly pct: number;
  readonly pctText: string;
  readonly tone: "calm" | "warn" | "danger";
  readonly canRewrite: boolean;
  readonly rewriteStacks: number;
  readonly throughputMult: number;
  readonly speedMult: number;
  readonly speedTaxPct: number;
}

export interface RewriteView {
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly ratio: number;
  readonly blocks: readonly RewriteBlock[];
  readonly smashed: number;
  readonly target: number;
}

export interface StickerShelfItem {
  readonly id: StickerId;
  readonly name: string;
  readonly iconId: string;
  readonly rarity: StickerRarity;
  readonly owned: boolean;
  readonly unseen: boolean;
  readonly passiveText: string;
  readonly hint: string;
  readonly flavor: string;
}

export interface StickersView {
  readonly visible: boolean;
  readonly ownedCount: number;
  readonly totalCount: number;
  readonly unseenCount: number;
  readonly items: readonly StickerShelfItem[];
  readonly cashBonusPct: number;
  readonly critBonusPp: number;
  readonly speedBonusPct: number;
  readonly xpBonusPct: number;
}

export interface AutopilotView {
  readonly phase: AutopilotPhase;
  readonly remainingSec: Seconds;
  readonly durationSec: Seconds;
  readonly ratio: number;
  readonly ticketsShipped: number;
  readonly dollarsEarned: Dollars;
  readonly bugsShipped: number;
  readonly canStart: boolean;
  readonly isRunning: boolean;
  readonly lastOutcome: AutopilotOutcome | null;
}

export interface RiskPolicyOption {
  readonly policy: RiskPolicy;
  readonly label: string;
  readonly sub: string;
}

export interface RiskPolicyView {
  readonly unlocked: boolean;
  readonly current: RiskPolicy;
  readonly options: readonly RiskPolicyOption[];
}

export interface QuirkCuesView {
  readonly critPrimed: boolean;
  readonly thinkingBubbleActive: boolean;
  readonly mergeLordChain: number;
  readonly mergeLordTarget: number;
  readonly mergeLordActive: boolean;
  readonly mergeLordRemainingSec: Seconds;
  readonly necromancerCount: number;
}

export interface EraStateView {
  readonly era: EraKind;
  readonly act: ActNumber;
  readonly careerLevel: CareerLevel;
  readonly isFinale: boolean;
}
