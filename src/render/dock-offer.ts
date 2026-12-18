/**
 * The persistent challenge queue above the Clicker Dock: promotion first, then every unlocked Act
 * boss. It does not depend on the dock focus, so the chip never blinks while the player cycles
 * Prompt → LGTM → Review; a second ready offer only adds a `+1 queued` badge. DOM-free (Vitest).
 */
import type { Command } from "../core/commands";
import { getActBoss } from "../core/content/act23/bosses-endings";
import type { GameState } from "../core/state";
import type { DockOffer } from "./dock-types";
import { availableBossIds, canPromoteToAct2, canStartBossNow } from "./objective-model";

interface QueuedOffer {
  readonly label: string;
  readonly command: Command;
  readonly isStartable: boolean;
}

function bossOffers(state: GameState): readonly QueuedOffer[] {
  const isStartable = canStartBossNow(state);
  return availableBossIds(state).flatMap((bossId) => {
    const boss = getActBoss(bossId);
    if (!boss) return [];
    const command: Command = { type: "StartBoss", bossId };
    return [{ label: `Start ${boss.name}`, command, isStartable }];
  });
}

/** Every ready offer in queue order: promotion (if ready), then each unlocked boss. */
export function buildOfferQueue(state: GameState): readonly QueuedOffer[] {
  const promotion: readonly QueuedOffer[] = canPromoteToAct2(state)
    ? [{ label: "Get promoted to Act 2", command: { type: "AdvanceToAct2" }, isStartable: true }]
    : [];
  return [...promotion, ...bossOffers(state)];
}

/** The head of the queue plus how many offers are ready (null when nothing is ready). */
export function buildDockOffer(state: GameState): DockOffer | null {
  const queue = buildOfferQueue(state);
  const head = queue[0];
  return head ? { ...head, queuedCount: queue.length } : null;
}

/** `+1 queued` badge text for a queue of `count` offers (null for a lone offer). */
export function queuedBadgeText(count: number): string | null {
  return count > 1 ? `+${String(count - 1)} queued` : null;
}
