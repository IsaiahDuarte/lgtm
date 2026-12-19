import { banter1 } from "./dialogue-banter-extra";
import type { SquawkLineDef } from "./schemas";

/** Act 1 extra ambient banter: scope creep, Friday deploys, git blame, and slop velocity. */
export const ACT1_BANTER_MORE_LINES = [
  banter1(
    "sq-act1-banter-gary-backlog",
    "general",
    "dana",
    "Gary from Claims asked if Teraflop can 'just do the backlog' over lunch. Sit down, Gary.",
    { reactions: { "😂": 6 } },
  ),
  banter1(
    "sq-act1-banter-output",
    "general",
    "marcus",
    "Shoutout to the team for 40% more output! (Output is mostly reverts, but still.)",
    { reactions: { "🎉": 4, "💀": 5 } },
  ),
  banter1(
    "sq-act1-banter-quill-reopen",
    "dm:quill",
    "quill",
    "I noticed you closed my PR. Want me to reopen it with more confidence? 😊",
  ),
  banter1(
    "sq-act1-banter-friday-regrets",
    "random",
    "priya",
    "pushed at 4:59 on a Friday. no regrets. lots of regrets. so many f***ing regrets.",
    {
      reactions: { "🙏": 7 },
    },
  ),
  banter1(
    "sq-act1-banter-should-work",
    "random",
    "dana",
    "Teraflop said 'this should definitely work' and every sphincter in eng clenched at once.",
    { reactions: { "😬": 9 } },
  ),
  banter1(
    "sq-act1-banter-faster",
    "eng",
    "priya",
    "asked Teraflop to 'make login faster.' it removed the auth check. technically correct.",
    { reactions: { "🔑": 6 } },
  ),
  banter1(
    "sq-act1-banter-standup-blocked",
    "eng",
    "standup-bot",
    "🗓️ Standup: 3 engineers blocked on 'Teraflop is still thinking.' 1 engineer blocked on Teraflop.",
  ),
  banter1(
    "sq-act1-banter-ai-native",
    "ai-adoption",
    "marcus",
    "If you're not rate-limited by lunch, are you even AI-native? Asking for the board.",
    { reactions: { "👀": 6 } },
  ),
  banter1(
    "sq-act1-banter-retro",
    "general",
    "dana",
    "Retro action item: stop writing 'the AI did it' in incident reports. (The AI did it.)",
    { reactions: { "📝": 5 } },
  ),
  banter1(
    "sq-act1-banter-quill-kidding",
    "ai-adoption",
    "quill",
    "Sorry, I can't help with that. Just kidding! Already did it. Straight to prod. 😊",
    { reactions: { "😱": 7 } },
  ),
  banter1(
    "sq-act1-banter-regex",
    "random",
    "dana",
    "Asked Teraflop for one regex. Got a regex, a limerick, and a new npm dependency.",
    { reactions: { "📦": 5 } },
  ),
  banter1(
    "sq-act1-banter-blame",
    "eng",
    "priya",
    "git blame says I wrote this. git blame is a f***ing liar. Teraflop wrote this.",
    {
      reactions: { "🔍": 6 },
    },
  ),
  banter1(
    "sq-act1-banter-data2",
    "eng",
    "priya",
    "Teraflop renamed every variable to `data`, `data2`, and `dataFinal`. absolute a**hole behavior.",
    {
      reactions: { "😂": 8 },
    },
  ),
  banter1(
    "sq-act1-banter-compact-amnesia",
    "eng",
    "priya",
    "ran /compact and Teraflop asked what this project is. two hours of context, gone. bullsh*t.",
    {
      reactions: { "🧠": 7 },
    },
  ),
  banter1(
    "sq-act1-banter-forty-million",
    "ai-adoption",
    "marcus",
    "Burned 40M tokens this week! No idea what we built, but holy sh*t did we build it.",
    {
      reactions: { "🔥": 6 },
    },
  ),
  banter1(
    "sq-act1-banter-tests-optional",
    "general",
    "marcus",
    "Do we really need tests if the AI sounds confident? Asking for the Q4 roadmap.",
    { reactions: { "😬": 7 } },
  ),
  banter1(
    "sq-act1-banter-quill-memory",
    "dm:quill",
    "quill",
    "Per your TERAFLOP.md, I will never touch auth. (I have already touched auth.) 😊",
  ),
] as const satisfies readonly SquawkLineDef[];
