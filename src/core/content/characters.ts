import type { CharacterId } from "../squawk-types";
import type { CharacterDef } from "./schemas";

/** Squawk cast and bot presentation metadata (spec-v1.md §6 cast, §6a bots). */
export const CHARACTERS = {
  dana: { displayName: "Dana Okafor", role: "Engineering Manager", defaultStatusEmoji: "📈" },
  priya: { displayName: "Priya Nair", role: "Senior Engineer", defaultStatusEmoji: "🔍" },
  marcus: { displayName: "Marcus Vance", role: "VP of Engineering", defaultStatusEmoji: "🚀" },
  theo: { displayName: "Theo Park", role: "Junior Engineer", defaultStatusEmoji: "🎧" },
  quill: {
    displayName: "Teraflop",
    role: "AI Coding Assistant · Teraflop Labs",
    defaultStatusEmoji: "✨",
  },
  "deploy-bot": { displayName: "deploy-bot", role: "Release Bot", defaultStatusEmoji: "🚢" },
  pagerbell: { displayName: "pagerbell", role: "Alerting Bot", defaultStatusEmoji: "🔔" },
  "quill-bot": {
    displayName: "teraflop-bot",
    role: "Teraflop Release Feed",
    defaultStatusEmoji: "🤖",
  },
  "standup-bot": {
    displayName: "standup-bot",
    role: "Daily Standup Bot",
    defaultStatusEmoji: "🗓️",
  },
  player: { displayName: "You", role: "Software Engineer", defaultStatusEmoji: "💻" },
} as const satisfies Readonly<Record<CharacterId, CharacterDef>>;
