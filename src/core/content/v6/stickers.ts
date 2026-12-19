/** Rarity tier for collectible laptop stickers. */
export type StickerRarity = "common" | "rare" | "legendary";

/** Passive stat category boosted by an owned laptop sticker. */
export type StickerPassiveKind =
  | "cashPct"
  | "critPp"
  | "speedPct"
  | "xpPct"
  | "vibeWinPp"
  | "offlinePct"
  | "mergeLordSec"
  | "necromancerPct"
  | "incidentLossPct"
  | "usersPerShipPct"
  | "oneShotPp"
  | "comboDecayPct";

/** Static definition of one of the 16 collectible V6 laptop stickers. */
export interface StickerDef {
  readonly id: string;
  readonly name: string;
  readonly iconId: string;
  readonly rarity: StickerRarity;
  readonly passiveKind: StickerPassiveKind;
  readonly passiveAmount: number;
  readonly passiveText: string;
  readonly hint: string;
  readonly flavor: string;
}

/**
 * All 16 collectible V6 laptop stickers.
 * Every `iconId` matches `STICKER_ICON_IDS` in `src/ui/icon-ids.ts` 1-for-1.
 */
export const V6_STICKERS = [
  {
    id: "merged-on-friday",
    name: "Merged on a Friday",
    iconId: "stk-friday",
    rarity: "rare",
    passiveKind: "cashPct",
    passiveAmount: 0.03,
    passiveText: "+3% cash",
    hint: "Ship a ticket with Friday Deploys active.",
    flavor: "4:58 PM deploy. Laptop closed by 4:59.",
  },
  {
    id: "ten-k-line-pr",
    name: "10,000-Line PR",
    iconId: "stk-10k-pr",
    rarity: "legendary",
    passiveKind: "cashPct",
    passiveAmount: 0.05,
    passiveText: "+5% all income",
    hint: "???",
    flavor: "Reviewer scrolled for 40 seconds and typed LGTM.",
  },
  {
    id: "survived-rm-rf",
    name: "Survived rm -rf",
    iconId: "stk-rm-rf",
    rarity: "rare",
    passiveKind: "incidentLossPct",
    passiveAmount: 0.05,
    passiveText: "-5% incident churn",
    hint: "Survive a YOLO rm -rf recovery.",
    flavor: "Turns out backups really do exist.",
  },
  {
    id: "works-on-my-machine",
    name: "Works On My Machine",
    iconId: "stk-wfm",
    rarity: "common",
    passiveKind: "vibeWinPp",
    passiveAmount: 0.02,
    passiveText: "+2% Vibe Check win odds",
    hint: "Roll a yellow outcome on Vibe Check.",
    flavor: "Then we shall ship your machine.",
  },
  {
    id: "ten-x-engineer",
    name: "10x Engineer",
    iconId: "stk-10x",
    rarity: "common",
    passiveKind: "critPp",
    passiveAmount: 0.01,
    passiveText: "+1% crit chance",
    hint: "Land 10 hunk crits in your career.",
    flavor: "Nine times the bugs, ten times the confidence.",
  },
  {
    id: "test-necromancer",
    name: "Test Necromancer",
    iconId: "stk-necro",
    rarity: "rare",
    passiveKind: "necromancerPct",
    passiveAmount: 0.1,
    passiveText: "+10% Necromancer bounty",
    hint: "Catch YOLO stance deleting tests 5 times.",
    flavor: "Resurrected the test suite for profit.",
  },
  {
    id: "one-shotted",
    name: "One-Shotted",
    iconId: "stk-oneshot",
    rarity: "rare",
    passiveKind: "oneShotPp",
    passiveAmount: 0.002,
    passiveText: "+0.2% One-Shot chance",
    hint: "Land a One-Shot jackpot hunk.",
    flavor: "Nobody understands it. Nobody dares touch it.",
  },
  {
    id: "merge-lord",
    name: "Merge Lord",
    iconId: "stk-merge-lord",
    rarity: "rare",
    passiveKind: "mergeLordSec",
    passiveAmount: 5,
    passiveText: "+5s Merge Lord duration",
    hint: "Activate Merge Lord by resolving 3 conflicts in a row.",
    flavor: "<<<<<< HEAD bows before you.",
  },
  {
    id: "rewrote-in-rust",
    name: "Rewrote It in Rust",
    iconId: "stk-rust",
    rarity: "rare",
    passiveKind: "speedPct",
    passiveAmount: 0.05,
    passiveText: "+5% stream speed",
    hint: "Complete The Rewrite successfully.",
    flavor: "Nobody asked, yet everyone respects the borrow checker.",
  },
  {
    id: "front-page",
    name: "Front Page",
    iconId: "stk-front-page",
    rarity: "rare",
    passiveKind: "usersPerShipPct",
    passiveAmount: 0.03,
    passiveText: "+3% users per ship",
    hint: "Finish a Front Page surge at Autoscale level 3.",
    flavor: "Top comment still insists they could build it in a weekend.",
  },
  {
    id: "combo-max",
    name: "x5 Combo",
    iconId: "stk-combo",
    rarity: "common",
    passiveKind: "xpPct",
    passiveAmount: 0.02,
    passiveText: "+2% XP",
    hint: "Reach a x5.0 Ship Streak combo.",
    flavor: "Spacebar warm to the touch.",
  },
  {
    id: "jackpot-ten",
    name: "x10 Jackpot",
    iconId: "stk-jackpot",
    rarity: "legendary",
    passiveKind: "cashPct",
    passiveAmount: 0.02,
    passiveText: "+2% cash",
    hint: "???",
    flavor: "Clean ship, ten-bagger payout, zero regrets.",
  },
  {
    id: "thinking",
    name: "Thinking...",
    iconId: "stk-thinking",
    rarity: "common",
    passiveKind: "critPp",
    passiveAmount: 0.01,
    passiveText: "+1% crit chance",
    hint: "Tap 10 Thinking bubbles to prime crits.",
    flavor: "Let me double-check my double-check of the plan.",
  },
  {
    id: "ship-it-blind",
    name: "Ship It Blind",
    iconId: "stk-blind",
    rarity: "rare",
    passiveKind: "vibeWinPp",
    passiveAmount: 0.02,
    passiveText: "+2% Vibe Check win odds",
    hint: "Win 3 Vibe Checks in a row.",
    flavor: "CI is just a vibe check with extra YAML.",
  },
  {
    id: "hands-off",
    name: "Hands Off the Wheel",
    iconId: "stk-autopilot",
    rarity: "legendary",
    passiveKind: "offlinePct",
    passiveAmount: 0.05,
    passiveText: "+5% offline rate",
    hint: "???",
    flavor: "You watched 60 seconds of pure autonomous shipping and survived.",
  },
  {
    id: "apology-tour",
    name: "Apologized 14 Times",
    iconId: "stk-apology",
    rarity: "common",
    passiveKind: "offlinePct",
    passiveAmount: 0.05,
    passiveText: "+5% offline rate",
    hint: "Return to an offline agent report with 14+ apologies.",
    flavor: "You're absolutely right! Let me fix that immediately.",
  },
] as const satisfies readonly StickerDef[];

/** Literal union of all 16 valid sticker IDs. */
export type V6StickerId = (typeof V6_STICKERS)[number]["id"];

const STICKER_MAP: ReadonlyMap<string, StickerDef> = new Map(
  V6_STICKERS.map((sticker) => [sticker.id, sticker]),
);

/** Looks up a V6 sticker definition by ID. */
export function getStickerDef(id: string): StickerDef | undefined {
  return STICKER_MAP.get(id);
}

/** Returns true when `id` is one of the 16 canonical V6 sticker IDs. */
export function isValidStickerId(id: string): id is V6StickerId {
  return STICKER_MAP.has(id);
}
