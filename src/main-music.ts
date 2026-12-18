/**
 * Composition-root music state driver: maps live GameState -> active story Act and dynamic
 * mix mood ("minigame" | "flow" | "normal"), updating MusicEngine only when values change.
 */
import type { ActNumber } from "./core/domain-types";
import type { GameState } from "./core/state";
import type { MusicEngine, MusicMood } from "./platform/audio-music-types";

/** Minimal MusicEngine surface required by createMusicStateDriver. */
export type MusicTarget = Pick<MusicEngine, "setAct" | "setMood">;

/** Frame-tick callback that synchronizes live GameState with the ambient MusicEngine. */
export type MusicStateDriver = (state: GameState) => void;

function isMinigameActive(state: GameState): boolean {
  if (state.mergeConflict !== null) return true;
  if (state.boss !== null) return true;
  return state.events.activeEvent?.kind === "incident";
}

function isFlowBurstActive(state: GameState): boolean {
  if (state.flow.activeRemainingSec > 0) return true;
  const active = state.events.activeEvent;
  return active?.kind === "golden_prompt" && active.phase === "active";
}

/** Resolves the dynamic mix mood for a GameState snapshot (minigame > flow > normal). */
export function resolveMusicMood(state: GameState): MusicMood {
  if (isMinigameActive(state)) return "minigame";
  if (isFlowBurstActive(state)) return "flow";
  return "normal";
}

/** Creates a zero-allocation tick driver that only calls setAct/setMood on transitions. */
export function createMusicStateDriver(music: MusicTarget): MusicStateDriver {
  let lastAct: ActNumber | null = null;
  let lastMood: MusicMood | null = null;
  return (state: GameState): void => {
    const act = state.clock.act;
    if (act !== lastAct) {
      lastAct = act;
      music.setAct(act);
    }
    const mood = resolveMusicMood(state);
    if (mood !== lastMood) {
      lastMood = mood;
      music.setMood(mood);
    }
  };
}
