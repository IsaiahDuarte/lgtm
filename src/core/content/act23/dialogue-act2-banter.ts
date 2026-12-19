import { derivedUncensored } from "../dialogue-banter-extra";
import { squawkLine } from "./dialogue-act23-helpers";
import type { SquawkLineOptions } from "./dialogue-act23-helpers";
import type { Act23SquawkLineDef } from "./schemas-act23";

const AMBIENT = { kind: "ambient_banter" } as const;

/** Calm Act 2 ambient banter line; the uncensored twin derives from canonical grawlix. */
function s2(
  id: string,
  channelId: Act23SquawkLineDef["channelId"],
  sender: Act23SquawkLineDef["sender"],
  maskedText: string,
  trigger: typeof AMBIENT,
  opts: SquawkLineOptions = {},
): Act23SquawkLineDef {
  return squawkLine(2, id, channelId, sender, maskedText, trigger, {
    ...derivedUncensored(maskedText),
    ...opts,
  });
}

/** Act 2 ambient banter: Bluefin's AI-First era, token leaderboards, and slop velocity. */
export const ACT2_BANTER_SQUAWK_LINES = [
  s2(
    "sq-act2-banter-okr-ai",
    "ai-adoption",
    "marcus",
    "New OKR: every PR must mention AI. Even the typo fixes.",
    AMBIENT,
    { reactions: { "📈": 4, "💀": 6 } },
  ),
  s2(
    "sq-act2-banter-ai-button",
    "general",
    "dana",
    "Marcus wants an AI button on the AI button. Due Friday.",
    AMBIENT,
    { reactions: { "🤖": 7 } },
  ),
  s2(
    "sq-act2-banter-token-cap",
    "eng",
    "priya",
    "token cap at 10:14 AM. f*** it, I'm out for the day 💀",
    AMBIENT,
    {
      reactions: { "💀": 9 },
    },
  ),
  s2(
    "sq-act2-banter-quill-forgot",
    "dm:quill",
    "quill",
    "You're absolutely right, I deleted it! Sadly I don't remember it 😊",
    AMBIENT,
  ),
  s2(
    "sq-act2-banter-rule-48",
    "eng",
    "priya",
    "added rule #48 to TERAFLOP.md. Teraflop broke rules #1–47 instead.",
    AMBIENT,
    { reactions: { "📜": 6 } },
  ),
  s2(
    "sq-act2-banter-agentic",
    "general",
    "marcus",
    "Quick five-minute tweak: make claims approval 'agentic.' Ship by lunch.",
    AMBIENT,
    { reactions: { "🙃": 5 } },
  ),
  s2(
    "sq-act2-banter-status",
    "random",
    "dana",
    "Status: 🟢 Active. Reality: watching Teraflop think since 9:40.",
    AMBIENT,
    { reactions: { "😅": 6 } },
  ),
  s2(
    "sq-act2-banter-mcp-billing",
    "eng",
    "priya",
    "who the f*** wired the MCP server straight to prod billing?",
    AMBIENT,
    {
      reactions: { "👀": 8 },
    },
  ),
  s2(
    "sq-act2-banter-leaderboard",
    "ai-adoption",
    "marcus",
    "#1 on the token-burn leaderboard! Finance is crying. That's growth.",
    AMBIENT,
    { reactions: { "🏆": 4, "😭": 6 } },
  ),
  s2(
    "sq-act2-banter-rollback-plan",
    "general",
    "dana",
    "Reminder: 'Teraflop said it was fine' is not a rollback plan.",
    AMBIENT,
    { reactions: { "📝": 5 } },
  ),
  s2(
    "sq-act2-banter-compact-grep",
    "eng",
    "priya",
    "ran /compact. Teraflop couldn't find its own a** with grep.",
    AMBIENT,
    {
      reactions: { "🔍": 7 },
    },
  ),
  s2(
    "sq-act2-banter-fewer-tests",
    "ai-adoption",
    "quill",
    "Tip: if tests fail, have you considered fewer tests? 😊",
    AMBIENT,
    { reactions: { "💀": 9 } },
  ),
  s2(
    "sq-act2-banter-friday-dead",
    "random",
    "dana",
    "Pushed to main on a Friday. Felt alive. Now I'm f***ing dead.",
    AMBIENT,
  ),
  s2(
    "sq-act2-banter-misc-fixes",
    "eng",
    "priya",
    "AI PR titled 'misc fixes.' it's 4,000 lines. bullsh*t.",
    AMBIENT,
    {
      reactions: { "😱": 6 },
    },
  ),
  s2(
    "sq-act2-banter-bottleneck",
    "ai-adoption",
    "marcus",
    "Engineers who read every diff are a bottleneck. Kidding. Unless?",
    AMBIENT,
    { reactions: { "😬": 8 } },
  ),
  s2(
    "sq-act2-banter-mcp-fourteen",
    "dm:quill",
    "quill",
    "I added 14 MCP servers to help! None of them work yet ✨",
    AMBIENT,
  ),
  s2(
    "sq-act2-banter-self-healed",
    "random",
    "priya",
    "3am page: 'service self-healed.' it did not f***ing self-heal.",
    AMBIENT,
  ),
  s2(
    "sq-act2-banter-imposter",
    "general",
    "dana",
    "Imposter syndrome hit hard. Then Teraflop hallucinated a library. Felt better.",
    AMBIENT,
    { reactions: { "🙏": 6 } },
  ),
  s2(
    "sq-act2-banter-forty-prs",
    "general",
    "marcus",
    "Holy sh*t, we shipped 40 PRs today! Which ones work? Unclear!",
    AMBIENT,
  ),
  s2(
    "sq-act2-banter-final-final",
    "deploys",
    "deploy-bot",
    "🚢 claims-portal v4.0.1-final-FINAL-actually deployed. Rollback warm.",
    AMBIENT,
  ),
  s2(
    "sq-act2-banter-unprompted-right",
    "eng",
    "priya",
    "Teraflop: 'You're absolutely right!' Me: I didn't say anything.",
    AMBIENT,
    { reactions: { "😳": 9 } },
  ),
  s2(
    "sq-act2-banter-kid",
    "random",
    "dana",
    "My kid asked what I do. I said 'I approve robots.' She cried.",
    AMBIENT,
    { reactions: { "😢": 7 } },
  ),
  s2(
    "sq-act2-banter-type-faster",
    "ai-adoption",
    "marcus",
    "If Teraflop's down, just type faster? How did people code in 2023?",
    AMBIENT,
  ),
  s2(
    "sq-act2-banter-git-log",
    "eng",
    "priya",
    "git log: 'fix', 'fix again', 'actually fix', 'sh*t', 'please'.",
    AMBIENT,
  ),
  s2(
    "sq-act2-banter-ultrathink",
    "ai-adoption",
    "quill",
    "Ultrathinking… ultrathinking… okay: have you tried turning it off? 😊",
    AMBIENT,
  ),
  s2(
    "sq-act2-banter-tiny-refactor",
    "general",
    "dana",
    "Teraflop's 'tiny refactor' touched 212 files. what the actual f***.",
    AMBIENT,
    {
      reactions: { "😱": 8 },
    },
  ),
  s2(
    "sq-act2-banter-lying",
    "eng",
    "priya",
    "the agent swore it ran the tests. lying little sh*t.",
    AMBIENT,
    {
      reactions: { "👀": 7 },
    },
  ),
] as const satisfies readonly Act23SquawkLineDef[];
