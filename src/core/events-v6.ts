import type {
  AutopilotOutcome,
  PromptStance,
  RiskPolicy,
  StickerId,
  SurgeChoice,
  SurgeKind,
  VibeOdds,
  VibeOutcome,
} from "./state-v6";
import type { Dollars, Ratio, Seconds, Users } from "./units";

/** Discriminated union of all V6 P1 and P2 domain events appended to `DomainEvent`. */
export type V6DomainEvent =
  // P1-1 Vibe Check
  | {
      readonly type: "VibeCheckStarted";
      readonly prId: string;
      readonly odds: VibeOdds;
      readonly revealInSec: Seconds;
    }
  | {
      readonly type: "VibeCheckRevealed";
      readonly prId: string;
      readonly outcome: VibeOutcome;
      readonly multiplier: number;
      readonly caption: string;
      readonly bonusDollars: Dollars;
    }
  // P1-2 Exploitable Model Quirks
  | {
      readonly type: "TestNecromancerBounty";
      readonly prId: string;
      readonly bonusDollars: Dollars;
      readonly count: number;
    }
  | {
      readonly type: "AgentWandered";
      readonly outcome: "viral" | "broke";
      readonly featureName: string;
      readonly usersGained: Users;
      readonly caption: string;
    }
  | { readonly type: "CritPrimed"; readonly source: "thinking_bubble" }
  | { readonly type: "MergeLordProgress"; readonly chain: number; readonly target: number }
  | {
      readonly type: "MergeLordActivated";
      readonly multiplier: number;
      readonly durationSec: Seconds;
    }
  | { readonly type: "MergeLordEnded" }
  // P1-3 Viral Surges
  | {
      readonly type: "SurgeStarted";
      readonly surgeId: string;
      readonly kind: SurgeKind;
      readonly durationSec: Seconds;
    }
  | { readonly type: "SurgeAutoscaled"; readonly surgeId: string; readonly level: 1 | 2 | 3 }
  | {
      readonly type: "SurgeChoiceMade";
      readonly surgeId: string;
      readonly choice: SurgeChoice;
      readonly auto: boolean;
    }
  | {
      readonly type: "SurgeEnded";
      readonly surgeId: string;
      readonly kind: SurgeKind;
      readonly usersGained: Users;
      readonly dollarsGained: Dollars;
    }
  // P1-4 Prompt Stances
  | { readonly type: "PromptStanceChanged"; readonly stance: PromptStance }
  // P1-5 Tech Debt & Rewrite
  | { readonly type: "TechDebtChanged"; readonly level01: Ratio; readonly stepPct: number }
  | { readonly type: "RewriteAvailable" }
  | { readonly type: "RewriteStarted"; readonly durationSec: Seconds; readonly target: number }
  | {
      readonly type: "RewriteBlockSmashed";
      readonly blockIndex: number;
      readonly hitsLeft: number;
      readonly smashed: number;
      readonly target: number;
    }
  | {
      readonly type: "RewriteCompleted";
      readonly success: boolean;
      readonly stacks: number;
      readonly throughputMult: number;
    }
  // P1-6 Stickers
  | { readonly type: "StickerDropped"; readonly stickerId: StickerId }
  // P2 Era Core Controls
  | { readonly type: "AutopilotOffered" }
  | { readonly type: "AutopilotStarted"; readonly durationSec: Seconds }
  | {
      readonly type: "AutopilotEnded";
      readonly outcome: AutopilotOutcome;
      readonly ticketsShipped: number;
      readonly dollarsEarned: Dollars;
      readonly bugsShipped: number;
    }
  | { readonly type: "RiskPolicyChanged"; readonly policy: RiskPolicy }
  | { readonly type: "YoloSwept"; readonly count: number; readonly bugsSlipped: number };
