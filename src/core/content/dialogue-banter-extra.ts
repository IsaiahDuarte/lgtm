import type { CharacterId, SquawkChannelId } from "../squawk-types";
import { unmaskGrawlix } from "./grawlix";
import type { SquawkLineDef } from "./schemas";

/** Seeded reactions for a calm Act 1 banter line. */
export interface BanterOptions {
  readonly reactions?: Readonly<Record<string, number>>;
}

/** Uncensored twin derived from canonical grawlix (`f***`/`sh*t`/`a**`), only when masked. */
export function derivedUncensored(maskedText: string): { readonly uncensoredText?: string } {
  return maskedText.includes("*") ? { uncensoredText: unmaskGrawlix(maskedText) } : {};
}

/** Builds a calm (non-banner, normal priority) Act 1 `ambient_banter` Squawk line; grawlix twins derive automatically. */
export function banter1(
  id: string,
  channelId: SquawkChannelId,
  sender: CharacterId,
  maskedText: string,
  opts: BanterOptions = {},
): SquawkLineDef {
  return {
    id,
    act: 1,
    channelId,
    sender,
    maskedText,
    ...derivedUncensored(maskedText),
    isBannerWorthy: false,
    priority: "normal",
    trigger: { kind: "ambient_banter" },
    ...(opts.reactions !== undefined ? { reactions: opts.reactions } : {}),
  };
}

/** Act 1 extra ambient banter: AI-dependency, token caps, and sycophant gaslighting. */
export const ACT1_BANTER_EXTRA_LINES = [
  banter1(
    "sq-act1-banter-quill-down",
    "eng",
    "priya",
    "f***, Teraflop is down — I literally don't know how to code anymore.",
    {
      reactions: { "💀": 12, "😭": 6 },
    },
  ),
  banter1(
    "sq-act1-banter-token-cap",
    "general",
    "dana",
    "Hit the 5-hour token cap at 10:14 AM. f***. Guess I'm out for the day 💀",
    {
      reactions: { "💀": 9 },
    },
  ),
  banter1(
    "sq-act1-banter-gaslit",
    "eng",
    "priya",
    "Teraflop deleted my working function, then said 'You're absolutely right!' f*** right off.",
    {
      reactions: { "🔥": 7 },
    },
  ),
  banter1(
    "sq-act1-banter-kpi",
    "ai-adoption",
    "marcus",
    "Reminder: tokens burned is now a KPI. Reading code does not burn tokens. Think about it.",
    { reactions: { "📈": 5, "💀": 4 } },
  ),
  banter1(
    "sq-act1-banter-quill-compact",
    "dm:quill",
    "quill",
    "I've compacted our conversation! Quick question: what language is this repo in? 😊",
  ),
  banter1(
    "sq-act1-banter-for-loop",
    "random",
    "dana",
    "Just watched a senior engineer type a for-loop by hand. Brave. Unsettling. Brave.",
    { reactions: { "😳": 6 } },
  ),
  banter1(
    "sq-act1-banter-retriever",
    "random",
    "priya",
    "vibe coding is pair programming with a golden retriever that skimmed Stack Overflow once.",
    { reactions: { "🐕": 8 } },
  ),
  banter1(
    "sq-act1-banter-five-minute",
    "general",
    "marcus",
    "Quick 5-minute tweak from the client: rebuild the claims portal as a chatbot. EOD?",
    { reactions: { "🙃": 7 } },
  ),
  banter1(
    "sq-act1-banter-main-vibes",
    "eng",
    "priya",
    "who the f*** pushed straight to main with the commit message 'vibes'",
    {
      reactions: { "👀": 9 },
    },
  ),
  banter1(
    "sq-act1-banter-oncall",
    "incidents",
    "pagerbell",
    "🔔 Friendly 3:07 AM reminder: you are on-call. The AI is not.",
  ),
  banter1(
    "sq-act1-banter-status-theater",
    "general",
    "dana",
    "My Squawk status says 'deep work.' I've been watching Teraflop think for 11 minutes.",
    { reactions: { "😅": 5 } },
  ),
  banter1(
    "sq-act1-banter-mcp",
    "eng",
    "priya",
    "MCP server sh*t the bed again. Teraflop can't reach the DB — safest week we've had.",
    {
      reactions: { "💀": 4 },
    },
  ),
  banter1(
    "sq-act1-banter-quill-assert",
    "ai-adoption",
    "quill",
    "Great news! I fixed the failing test with `expect(true).toBe(true)`. ✨",
    { reactions: { "💀": 8 } },
  ),
  banter1(
    "sq-act1-banter-payroll",
    "ai-adoption",
    "marcus",
    "Token bill passed payroll this month. Huge milestone for the AI transformation 🚀",
    { reactions: { "🚀": 3, "😬": 9 } },
  ),
  banter1(
    "sq-act1-banter-cursorrules",
    "eng",
    "priya",
    "rule #1 in .terafloprules: don't touch .env. Teraflop's first f***ing tool call: Read(.env).",
    {
      reactions: { "📜": 6 },
    },
  ),
  banter1(
    "sq-act1-banter-imposter",
    "random",
    "dana",
    "Imposter syndrome update: I feel like a fraud, and now the autocomplete does too.",
    { reactions: { "🙏": 5 } },
  ),
  banter1(
    "sq-act1-banter-heavy-lifting",
    "eng",
    "priya",
    "reviewing a 3,000-line AI PR. 'LGTM' is doing some heavy f***ing lifting.",
    {
      reactions: { "💯": 6 },
    },
  ),
] as const satisfies readonly SquawkLineDef[];
