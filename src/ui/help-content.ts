/**
 * Copy for the `?` How to play Guide (`help-modal.ts` + `guide-panels.ts`):
 * 4 tabs (Basics · Bugs · Economy · Keys) backed by scannable items without raw status colours.
 */
import { BRAND } from "../core/content/brand";
import type { SpriteIconId } from "./icon-ids";

export type GuideTabId = "basics" | "bugs" | "economy" | "keys";

export interface GuideItem {
  readonly glyph: string;
  readonly iconId?: SpriteIconId;
  readonly glyphClass?: string;
  readonly text: string;
}

export interface GuideSection {
  readonly heading: string;
  readonly items: readonly GuideItem[];
}

export interface ShortcutItem {
  readonly key: string;
  readonly label: string;
}

export const CORE_LOOP: GuideSection = {
  heading: "The loop",
  items: [
    { glyph: "1", text: `Prompt your AI — spend ◆ tokens and ${BRAND} streams a code change.` },
    {
      glyph: "2",
      text: "LGTM or Review — LGTM pays cash (+$, up to 1.5× streak) but skips checks.",
    },
    {
      glyph: "R",
      text: "Line review — costs 1 ◆ once per change; each tap checks a line and pays XP.",
    },
    { glyph: "3", text: "Open the PR — once every change is in, ship the ticket to users." },
    {
      glyph: "4",
      text: "Merge to Prod — users pay $/min; spend it on Upgrades to scale up.",
    },
  ],
};

export const SPOT_BUGS: GuideSection = {
  heading: "How to spot bugs",
  items: [
    { glyph: "TODO", text: "Stubs — a TODO or empty body where real logic should be." },
    { glyph: "KEY", text: "Hard-coded secret — an API key or password pasted into code." },
    { glyph: "TEST", text: "Deleted test — removes tests to make CI go green." },
    { glyph: "±1", text: "Off-by-one — <= where < belongs, or a loop running too far." },
    { glyph: "?.", text: "Missing null check or await — .x on something maybe-undefined." },
    { glyph: "IMP", text: "Hallucinated import — a package or helper that doesn't exist." },
    {
      glyph: "XP",
      text: "Review catches them for you: reaching a bug fixes it (+15 XP). Clean code +4 XP.",
    },
    {
      glyph: "Scan",
      text: "Speed Reading checks more lines per tap; Auto-Scan reviews changes later.",
    },
  ],
};

export const CURRENCIES: GuideSection = {
  heading: "Currencies & career",
  items: [
    {
      glyph: "$",
      iconId: "dollar",
      text: "Cash — from LGTM (Review pays $0) and users' $/min. Buys Tools and AI models.",
    },
    {
      glyph: "◆",
      iconId: "token",
      text: "Tokens — fuel Prompts and Review (1 ◆, free in a Golden Prompt). Refill over time.",
    },
    {
      glyph: "XP",
      iconId: "sparkle",
      text: "Experience — from Review (+15 XP bug, +4 XP clean) and shipping. Buys Skills.",
    },
    {
      glyph: "L",
      iconId: "book",
      text: "Lessons — from incident postmortems. Buy permanent Practices.",
    },
    {
      glyph: "Users",
      iconId: "users",
      text: "Users / Cap — users drive $/min. Add servers before overload cuts income.",
    },
    {
      glyph: "Lvl",
      iconId: "career",
      text: "Promotion — career XP fills Junior → Mid. Spending XP on Skills never lowers it.",
    },
  ],
};

export const EVENTS: GuideSection = {
  heading: "Events & minigames",
  items: [
    {
      glyph: "Flow",
      iconId: "mug",
      text: "Flow State — fill the coffee mug and tap it for 3× speed at half token cost.",
    },
    {
      glyph: "Gold",
      iconId: "golden-prompt",
      text: "Golden Prompt — claim the gold bar fast for a 5× speed burst.",
    },
    {
      glyph: "DM",
      iconId: "squawk",
      text: "Squawk DMs — accept a timed goal (CEO Demo, Clean Ship…) for bonus $ and XP.",
    },
    {
      glyph: "Sev",
      iconId: "incident-siren",
      text: "Incidents — work pauses; match root-cause logs fast and pick a fix for Lessons.",
    },
    {
      glyph: "Boss",
      iconId: "boss-shield",
      text: "Bosses — hit the target before the clock runs out to clear the act.",
    },
    {
      glyph: "Git",
      iconId: "merge-conflict",
      text: "Merge conflicts — pick ours or theirs per block using the ticket hint.",
    },
  ],
};

export const HELP_SECTIONS: readonly GuideSection[] = [CORE_LOOP, SPOT_BUGS, CURRENCIES, EVENTS];

export const GUIDE_TABS: readonly { readonly id: GuideTabId; readonly label: string }[] = [
  { id: "basics", label: "Basics" },
  { id: "bugs", label: "Bugs" },
  { id: "economy", label: "Economy" },
  { id: "keys", label: "Keys" },
];

export const SHORTCUT_ITEMS: readonly ShortcutItem[] = [
  { key: "Space", label: "Prompt / primary" },
  { key: "R", label: "Review" },
  { key: "L", label: "Toggle Prompt Latch" },
  { key: "Shift+Q", label: "Batch Skim boilerplate" },
  { key: "1–4", label: "Code · Upgrades · Squawk · Career" },
  { key: "?", label: "How to play" },
  { key: ",", label: "Settings" },
  { key: "Esc", label: "Back / close" },
];
