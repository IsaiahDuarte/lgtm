import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";

/** Sends a player Command to the shell (which forwards it to core.step()). */
export type Dispatch = (command: Command) => void;

/** Presentation preferences the renderer reads (owned by the shell / platform storage). */
export interface RenderPrefs {
  readonly reducedMotion: boolean;
  /** Uncensored Chat: spicy prompt/reply flavor lines swear for real instead of grawlix. */
  readonly uncensoredChat?: boolean;
}

/** Everything a renderer view needs from the composition root. */
export interface RenderContext {
  readonly dispatch: Dispatch;
  readonly prefs: () => RenderPrefs;
}

/** Uniform lifecycle contract every renderer module exports. */
export interface RenderView {
  readonly element: HTMLElement;
  /** Applies the latest state + the events emitted since the previous update (guarded DOM writes only). */
  update(state: GameState, events: readonly DomainEvent[]): void;
  destroy(): void;
}
