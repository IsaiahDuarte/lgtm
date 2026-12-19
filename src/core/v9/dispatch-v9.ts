import { assertNever } from "../assert";
import type { Command } from "../commands";
import type { GameState } from "../state";
import type { StepResult } from "../step-result";
import { batchSkimBoilerplate, togglePromptLatch } from "./act1-automation";
import { assignRoleSeat } from "./agent-org";
import { pickPostmortemPerk, switchSquad } from "./endless-org";
import { resolveEscalation, setPlaybookRouting } from "./routing-escalations";
import { respondTeachOffer } from "./teach-the-bot";

/** Union of all V9 player commands routed to `dispatchV9`. */
export type V9Command = Extract<
  Command,
  | { readonly type: "TogglePromptLatch" }
  | { readonly type: "BatchSkimBoilerplate" }
  | { readonly type: "RespondTeachOffer" }
  | { readonly type: "AssignRoleSeat" }
  | { readonly type: "SetPlaybookRouting" }
  | { readonly type: "ResolveEscalation" }
  | { readonly type: "PickPostmortemPerk" }
  | { readonly type: "SwitchSquad" }
>;

/** Type guard identifying V9 commands for `step-dispatch.ts`. */
export function isV9Command(command: Command): command is V9Command {
  return (
    command.type === "TogglePromptLatch" ||
    command.type === "BatchSkimBoilerplate" ||
    command.type === "RespondTeachOffer" ||
    command.type === "AssignRoleSeat" ||
    command.type === "SetPlaybookRouting" ||
    command.type === "ResolveEscalation" ||
    command.type === "PickPostmortemPerk" ||
    command.type === "SwitchSquad"
  );
}

/** Pure command dispatcher for all V9 player commands. */
export function dispatchV9(state: GameState, command: V9Command): StepResult {
  switch (command.type) {
    case "TogglePromptLatch":
      return togglePromptLatch(state, command.enabled);
    case "BatchSkimBoilerplate":
      return batchSkimBoilerplate(state);
    case "RespondTeachOffer":
      return respondTeachOffer(state, command.accept);
    case "AssignRoleSeat":
      return assignRoleSeat(state, command.seatId, command.tier, command.role);
    case "SetPlaybookRouting":
      return setPlaybookRouting(state, command.riskClass, command.playbook);
    case "ResolveEscalation":
      return resolveEscalation(state, command.escalationId, command.decision);
    case "PickPostmortemPerk":
      return pickPostmortemPerk(state, command.perkId);
    case "SwitchSquad":
      return switchSquad(state, command.squadIndex);
    default:
      return assertNever(command);
  }
}
