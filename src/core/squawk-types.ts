import type { Seconds } from "./units";

/** Cast and bot identifiers used across Squawk channels, roster, banners, and DMs. */
export type CharacterId =
  | "dana"
  | "priya"
  | "marcus"
  | "theo"
  | "quill"
  | "deploy-bot"
  | "pagerbell"
  | "quill-bot"
  | "standup-bot"
  | "player";

/** Public channels always present in Squawk. */
export type SquawkPublicChannelId =
  "general" | "eng" | "incidents" | "deploys" | "random" | "ai-adoption";

/** Per-character direct message channel identifier. */
export type SquawkDmChannelId = `dm:${CharacterId}`;

/** All valid Squawk channel identifiers (public channels plus per-person DMs). */
export type SquawkChannelId = SquawkPublicChannelId | SquawkDmChannelId;

/** Exhaustive list of all public and DM Squawk channel IDs for cast-free iteration. */
export const ALL_SQUAWK_CHANNEL_IDS: readonly SquawkChannelId[] = [
  "general",
  "eng",
  "incidents",
  "deploys",
  "random",
  "ai-adoption",
  "dm:dana",
  "dm:priya",
  "dm:marcus",
  "dm:theo",
  "dm:quill",
  "dm:deploy-bot",
  "dm:pagerbell",
  "dm:quill-bot",
  "dm:standup-bot",
  "dm:player",
];

/** Presence indicator for a character in the Squawk roster. */
export type CharacterStatus = "online" | "ooo" | "laid_off" | "typing";

/** Category of one-tap coworker DM decision. */
export type SquawkDmDecisionKind =
  "review_request" | "eod_demo" | "skip_tests" | "clean_ship" | "prompt_sprint" | "job_offer";

/** Template interpolation values passed to presentation-layer dialogue formatters. */
export type SquawkTemplateVars = Readonly<Record<string, string | number>>;

/** Single message inside a Squawk channel (stores lineId + vars so Uncensored masking stays presentation-only). */
export interface SquawkMessage {
  readonly id: string;
  readonly sender: CharacterId;
  readonly lineId: string;
  readonly vars?: SquawkTemplateVars;
  readonly createdAtSec: Seconds;
  readonly reactions: Readonly<Record<string, number>>;
  readonly reactive?: true;
}

/** Per-channel unread state and message history in Squawk. */
export interface SquawkChannelState {
  readonly unreadCount: number;
  readonly mentionCount: number;
  readonly messages: readonly SquawkMessage[];
}

/** Push notification banner sliding down from the top of the screen. */
export interface SquawkBanner {
  readonly id: string;
  readonly messageId: string;
  readonly channelId: SquawkChannelId;
  readonly sender: CharacterId;
  readonly lineId: string;
  readonly vars?: SquawkTemplateVars;
  readonly count: number;
  readonly createdAtSec: Seconds;
  readonly priority: "normal" | "urgent";
}

/** One-tap decision prompt sent via coworker DM. */
export interface SquawkDmDecision {
  readonly id: string;
  readonly kind: SquawkDmDecisionKind;
  readonly sender: CharacterId;
  readonly lineId: string;
  readonly vars?: SquawkTemplateVars;
  readonly acceptLabel: string;
  readonly declineLabel: string;
  readonly createdAtSec: Seconds;
}

/** Root serializable state for the in-game Squawk chat app. */
export interface SquawkState {
  readonly channels: Readonly<Partial<Record<SquawkChannelId, SquawkChannelState>>>;
  readonly roster: Readonly<Record<CharacterId, CharacterStatus>>;
  readonly activeBanners: readonly SquawkBanner[];
  readonly pendingDmDecision: SquawkDmDecision | null;
  readonly lastCalmBannerAtSec: Seconds | null;
  readonly lastRateLimitChatterAtSec: Seconds | null;
  readonly lastAmbientBanterAtSec: Seconds | null;
  readonly lastDmDecisionAtSec: Seconds | null;
  readonly lastDmDecisionKind: SquawkDmDecisionKind | null;
  readonly recentLineIds: readonly string[];
}

function emptyChannel(): SquawkChannelState {
  return { unreadCount: 0, mentionCount: 0, messages: [] };
}

function createInitialRoster(): Readonly<Record<CharacterId, CharacterStatus>> {
  return {
    dana: "online",
    priya: "online",
    marcus: "online",
    theo: "online",
    quill: "online",
    "deploy-bot": "online",
    pagerbell: "online",
    "quill-bot": "online",
    "standup-bot": "online",
    player: "online",
  };
}

/** Creates the initial Squawk state with empty public channels and online roster. */
export function createInitialSquawkState(): SquawkState {
  return {
    channels: {
      general: emptyChannel(),
      eng: emptyChannel(),
      incidents: emptyChannel(),
      deploys: emptyChannel(),
      random: emptyChannel(),
      "ai-adoption": emptyChannel(),
    },
    roster: createInitialRoster(),
    activeBanners: [],
    pendingDmDecision: null,
    lastCalmBannerAtSec: null,
    lastRateLimitChatterAtSec: null,
    lastAmbientBanterAtSec: null,
    lastDmDecisionAtSec: null,
    lastDmDecisionKind: null,
    recentLineIds: [],
  };
}
