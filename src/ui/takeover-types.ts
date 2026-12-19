/**
 * Shared contracts between the takeover host and its per-event panes, plus the structural dock
 * types the composition root hands to the Clicker Dock (render never imports ui, so these mirror
 * `render/dock-takeover.ts` by shape).
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";

/** One event's body inside the takeover (below the band). */
export interface TakeoverPane {
  readonly element: HTMLElement;
  update(state: GameState, events: readonly DomainEvent[]): void;
  destroy?(): void;
}

export interface TakeoverDockAction {
  readonly id: string;
  readonly label: string;
  readonly sub: string;
  readonly tone: "approve" | "neutral" | "danger" | "ours" | "theirs";
  readonly key: string | null;
  readonly disabled: boolean;
  readonly run: () => void;
}

export interface TakeoverDock {
  readonly kind: string;
  readonly status: string | null;
  readonly actions: readonly TakeoverDockAction[];
}

export interface TakeoverOffer {
  readonly label: string;
  readonly run: () => void;
}

/** Renders one line of TypeScript with syntax highlighting (injected from render by main). */
export type CodeLineRenderer = (text: string) => HTMLElement;
