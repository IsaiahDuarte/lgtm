/** Composition-root sound routing: DomainEvents → procedural WebAudio patches (platform/audio-sounds). */
import type { DomainEvent } from "./core/events";
import type { AudioEngine } from "./platform/audio-engine";
import { SOUND_PATCHES } from "./platform/audio-sounds";
import type { SoundKey } from "./platform/audio-sounds";
import type { SoundDispatcher } from "./shell/game-loop";

/** Acts 2-3 events reuse the existing patches (no new synth code): event type → patch key. */
const SOUND_ALIASES: Readonly<Partial<Record<DomainEvent["type"], SoundKey>>> = {
  GoldenPromptSpawned: "GoldenPromptActivated",
  AchievementUnlocked: "GoldenPromptActivated",
  BossStarted: "IncidentTriggered",
  EndingReached: "FlowStateActivated",
  LayoffsTriggered: "IncidentTriggered",
  MergeConflictTriggered: "PrBounced",
};

function soundKeyFor(event: DomainEvent): SoundKey {
  if (event.type === "BossCompleted") return event.victory ? "TicketShipped" : "PrBounced";
  if (event.type === "MergeConflictTriggered" && event.resolved) return "HunkAccepted";
  return SOUND_ALIASES[event.type] ?? event.type;
}

/** Routes DomainEvents to procedural WebAudio sound patches with a monotonic variation seed. */
export function createSoundDispatcher(audio: AudioEngine): SoundDispatcher {
  let variationSeed = 0;
  return (event) => {
    const cue = SOUND_PATCHES[soundKeyFor(event)];
    if (!cue) return;
    variationSeed += 1;
    audio.play(cue.channel, cue.patch, variationSeed);
  };
}
