import type { ActNumber } from "../../domain-types";
import type { CharacterId, SquawkChannelId } from "../../squawk-types";
import type { SquawkLineDecision } from "../schemas";
import type { Act23SquawkLineDef, Act23SquawkTrigger, SquawkRosterEffect } from "./schemas-act23";

/** Optional presentation and beat metadata passed to `squawkLine()`. */
export interface SquawkLineOptions {
  readonly uncensoredText?: string;
  readonly vars?: readonly string[];
  readonly banner?: boolean;
  readonly priority?: "normal" | "urgent";
  readonly decision?: SquawkLineDecision;
  readonly beatId?: string;
  readonly order?: number;
  readonly reactions?: Readonly<Record<string, number>>;
  readonly rosterEffects?: readonly SquawkRosterEffect[];
}

/** Builds a typed Act 2-3 Squawk dialogue line with calm defaults (`banner: false`, `normal`). */
export function squawkLine<const Id extends string>(
  act: ActNumber,
  id: Id,
  channelId: SquawkChannelId,
  sender: CharacterId,
  maskedText: string,
  trigger: Act23SquawkTrigger,
  opts: SquawkLineOptions = {},
): Act23SquawkLineDef & { readonly id: Id } {
  return {
    id,
    act,
    channelId,
    sender,
    maskedText,
    ...(opts.uncensoredText !== undefined ? { uncensoredText: opts.uncensoredText } : {}),
    ...(opts.vars !== undefined ? { vars: opts.vars } : {}),
    isBannerWorthy: opts.banner ?? false,
    priority: opts.priority ?? "normal",
    trigger,
    ...(opts.decision !== undefined ? { decision: opts.decision } : {}),
    ...(opts.beatId !== undefined ? { beatId: opts.beatId } : {}),
    ...(opts.order !== undefined ? { order: opts.order } : {}),
    ...(opts.reactions !== undefined ? { reactions: opts.reactions } : {}),
    ...(opts.rosterEffects !== undefined ? { rosterEffects: opts.rosterEffects } : {}),
  };
}
