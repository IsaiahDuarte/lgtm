import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";

/** Sends a player Command to the shell (which forwards it to core.step()). */
export type Dispatch = (command: Command) => void;

/**
 * Device/presentation preferences the UI reads but never owns.
 * The shell keeps them in platform/storage.ts and exposes the current snapshot via `prefs()`.
 */
export interface PresentationPrefs {
  readonly reducedMotion: boolean;
  readonly uncensoredChat: boolean;
}

/** Everything a UI view needs from the composition root. */
export interface UiContext {
  readonly dispatch: Dispatch;
  readonly prefs: () => PresentationPrefs;
}

/** Uniform lifecycle contract every UI chrome/panel module exports. */
export interface UiView {
  readonly element: HTMLElement;
  /** Applies the latest state + the events emitted since the previous update (guarded DOM writes only). */
  update(state: GameState, events: readonly DomainEvent[]): void;
  destroy(): void;
}
