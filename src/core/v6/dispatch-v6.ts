import { assertNever } from "../assert";
import type { Command } from "../commands";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { cancelAutopilot, startAutopilot } from "./autopilot";
import { smashRewriteBlock, startRewrite } from "./rewrite";
import { setRiskPolicy, yoloSweep } from "./risk-policy";
import { setPromptStance } from "./stance";
import { markStickersSeen } from "./stickers";
import { autoscaleSurge, resolveInfluencerBug } from "./surges";
import { startVibeCheck } from "./vibe-check";

/** Union of all V6 P1 + P2 player commands routed to `dispatchV6`. */
export type V6Command = Extract<
  Command,
  | { readonly type: "StartVibeCheck" }
  | { readonly type: "SetPromptStance" }
  | { readonly type: "AutoscaleSurge" }
  | { readonly type: "ResolveInfluencerBug" }
  | { readonly type: "StartRewrite" }
  | { readonly type: "SmashRewriteBlock" }
  | { readonly type: "MarkStickersSeen" }
  | { readonly type: "StartAutopilot" }
  | { readonly type: "CancelAutopilot" }
  | { readonly type: "SetRiskPolicy" }
  | { readonly type: "YoloSweep" }
>;

/** Type guard identifying V6 P1 + P2 commands for `step-dispatch.ts`. */
export function isV6Command(command: Command): command is V6Command {
  return (
    command.type === "StartVibeCheck" ||
    command.type === "SetPromptStance" ||
    command.type === "AutoscaleSurge" ||
    command.type === "ResolveInfluencerBug" ||
    command.type === "StartRewrite" ||
    command.type === "SmashRewriteBlock" ||
    command.type === "MarkStickersSeen" ||
    command.type === "StartAutopilot" ||
    command.type === "CancelAutopilot" ||
    command.type === "SetRiskPolicy" ||
    command.type === "YoloSweep"
  );
}

/** Pure command dispatcher for all V6 P1 + P2 player commands. */
export function dispatchV6(state: GameState, command: V6Command): StepResult {
  switch (command.type) {
    case "StartVibeCheck":
      return startVibeCheck(state, command.prId);
    case "SetPromptStance":
      return setPromptStance(state, command.stance);
    case "AutoscaleSurge":
      return autoscaleSurge(state);
    case "ResolveInfluencerBug":
      return resolveInfluencerBug(state, command.choice);
    case "StartRewrite":
      return startRewrite(state);
    case "SmashRewriteBlock":
      return smashRewriteBlock(state, command.blockIndex);
    case "MarkStickersSeen":
      return markStickersSeen(state);
    case "StartAutopilot":
      return startAutopilot(state);
    case "CancelAutopilot":
      return cancelAutopilot(state);
    case "SetRiskPolicy":
      return setRiskPolicy(state, command.policy);
    case "YoloSweep":
      return yoloSweep(state);
    default:
      return assertNever(command);
  }
}
