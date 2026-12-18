/**
 * Copy for the `?` How to Play modal (help-modal.ts renders it). Five scannable sections — core
 * loop, spotting bugs, currencies & promotion, events & minigames, shortcuts — each a short list of
 * one-line items. Numbers mirror core tuning (LGTM streak up to 1.5×, Review 1 ◆ → +15 / +4 XP,
 * Flow 3× / half tokens, Golden Prompt 5×).
 */

export interface GuideItem {
  readonly glyph: string;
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

const CORE_LOOP: GuideSection = {
  heading: "Core loop",
  items: [
    { glyph: "1", text: "Prompt (Space) — spend ◆ tokens and Quill streams a code change." },
    {
      glyph: "2",
      text: "LGTM (Space) — free and instant: pays cash (+$), up to 1.5× on a streak, but skips bug checks.",
    },
    {
      glyph: "R",
      text: "Review (R) — costs 1 ◆ once per change; each tap checks the next line. Pays XP, not cash.",
    },
    { glyph: "3", text: "Open PR — once every change is in, ship the ticket to users." },
    {
      glyph: "4",
      text: "Scale up — users pay $/min; spend it on Upgrades so the loop runs itself.",
    },
  ],
};

const SPOT_BUGS: GuideSection = {
  heading: "How to spot bugs",
  items: [
    {
      glyph: "TODO",
      glyphClass: "help-glyph-bug",
      text: "Stubs — a TODO or empty body where the real logic should be.",
    },
    {
      glyph: "KEY",
      glyphClass: "help-glyph-bug",
      text: "Hardcoded secrets — an API key or password pasted into the code.",
    },
    {
      glyph: "TEST",
      glyphClass: "help-glyph-bug",
      text: "Deleted tests — the change removes tests to make CI go green.",
    },
    {
      glyph: "±1",
      glyphClass: "help-glyph-bug",
      text: "Off-by-one — <= where < belongs, or a loop that runs one step too far.",
    },
    {
      glyph: "?.",
      glyphClass: "help-glyph-bug",
      text: "Missing await or null check — a promise used as a value, or .x on something maybe-undefined.",
    },
    {
      glyph: "IMP",
      glyphClass: "help-glyph-bug",
      text: "Hallucinated imports — a package or helper that doesn't exist.",
    },
    {
      glyph: "XP",
      glyphClass: "help-glyph-xp",
      text: "Review catches them for you: the cursor reaches the bug, it's fixed (+15 XP). Clean code +4 XP.",
    },
    {
      glyph: "Scan",
      text: "Speed Reading checks more lines per tap; Auto-Scan Skills review changes for you later.",
    },
  ],
};

const CURRENCIES: GuideSection = {
  heading: "Currencies & career",
  items: [
    {
      glyph: "$",
      glyphClass: "help-glyph-usd",
      text: "Budget — from LGTM (Review pays $0) and users' $/min. Buys Tools and faster AI models.",
    },
    {
      glyph: "◆",
      glyphClass: "help-glyph-tokens",
      text: "Tokens — spent to Prompt and to Review (1 ◆, free in a Golden Prompt). They refill over time.",
    },
    {
      glyph: "XP",
      glyphClass: "help-glyph-xp",
      text: "Experience — from Review (+15 XP per bug caught, +4 XP clean) and shipping. Buys Skills.",
    },
    {
      glyph: "L",
      glyphClass: "help-glyph-lessons",
      text: "Lessons — from incident postmortems. Buy permanent Practices.",
    },
    {
      glyph: "Users",
      glyphClass: "help-glyph-users",
      text: "Users / Cap — users drive $/min. Add server capacity before overload cuts income.",
    },
    {
      glyph: "Lvl",
      text: "Promotion — career XP fills Junior → Mid. Spending XP on Skills never lowers it.",
    },
  ],
};

const EVENTS: GuideSection = {
  heading: "Events & minigames",
  items: [
    {
      glyph: "Flow",
      text: "Coffee mug — fills as you work; tap it when full for 3× speed at half token cost.",
    },
    { glyph: "Gold", text: "Golden Prompt — claim the gold bar fast for a 5× speed burst." },
    {
      glyph: "DM",
      text: "Squawk DM challenges — accept a timed goal (CEO Demo, Clean Ship…) for bonus $ and XP.",
    },
    {
      glyph: "Sev",
      text: "Incidents — work pauses; match the root-cause log lines fast and pick a fix for Lessons.",
    },
    { glyph: "Boss", text: "Bosses — hit the target before the clock runs out to clear the act." },
    {
      glyph: "Git",
      text: "Merge conflicts — pick ours or theirs per block; the ticket hint tells you which.",
    },
  ],
};

export const HELP_SECTIONS: readonly GuideSection[] = [CORE_LOOP, SPOT_BUGS, CURRENCIES, EVENTS];

export const SHORTCUT_ITEMS: readonly ShortcutItem[] = [
  { key: "Space", label: "Primary dock action (hold to keep prompting)" },
  { key: "R", label: "Review the active change (each press checks the next line)" },
  { key: "?", label: "Open this How to Play guide" },
  { key: "Esc", label: "Close a modal or return from a detail view" },
];
