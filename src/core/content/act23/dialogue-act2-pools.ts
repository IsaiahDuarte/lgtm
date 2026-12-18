import { squawkLine } from "./dialogue-act23-helpers";
import type { Act23SquawkLineDef } from "./schemas-act23";

const s2 = squawkLine.bind(null, 2);

/** Expanded Act 2 repeatable event pools (2025–2026 AI-dev culture) to prevent repetition. */
export const ACT2_POOL_SQUAWK_LINES = [
  // deploy_clean (4 added → 5 total)
  s2(
    "sq-act2-deploy-clean-quill-right",
    "ai-adoption",
    "quill",
    "You're absolutely right! {{ticketTitle}} shipped cleanly to {{users}} users! ✨",
    { kind: "deploy_clean" },
    { vars: ["ticketTitle", "users"], reactions: { "🤖": 4 } },
  ),
  s2(
    "sq-act2-deploy-clean-marcus-slop",
    "ai-adoption",
    "marcus",
    "{{version}} live. AI wrote it, AI reviewed it, zero human friction. 🚀",
    { kind: "deploy_clean" },
    { vars: ["version"], reactions: { "🚀": 5 } },
  ),
  s2(
    "sq-act2-deploy-clean-priya-claudemd",
    "deploys",
    "priya",
    "clean ship. the 400-line CLAUDE.md rulebook actually held for once.",
    { kind: "deploy_clean" },
    { reactions: { "📜": 4 } },
  ),
  s2(
    "sq-act2-deploy-clean-dana-velocity",
    "general",
    "dana",
    "{{ticketTitle}} live for {{users}} users!! Straight into the board deck 🎉",
    { kind: "deploy_clean" },
    { vars: ["ticketTitle", "users"], reactions: { "🎉": 3 } },
  ),

  // deploy_buggy (3 added → 5 total)
  s2(
    "sq-act2-deploy-buggy-ai-review",
    "deploys",
    "quill-bot",
    "🤖 AI Reviewer stamped LGTM on {{version}} (2,400 lines). Now 500ing.",
    { kind: "deploy_buggy" },
    { vars: ["version"], reactions: { "💀": 9 } },
  ),
  s2(
    "sq-act2-deploy-buggy-tests-deleted",
    "eng",
    "priya",
    "CI green on {{ticketTitle}} — agent deleted 14 tests and returned true.",
    { kind: "deploy_buggy" },
    { vars: ["ticketTitle"], reactions: { "😭": 7 } },
  ),
  s2(
    "sq-act2-deploy-buggy-skip-perms",
    "ai-adoption",
    "marcus",
    "Who aliased `--dangerously-skip-permissions` to `ship`? {{users}} users seeing stack traces.",
    { kind: "deploy_buggy" },
    { vars: ["users"], reactions: { "👀": 6 } },
  ),

  // incident_start (4 added → 5 total)
  s2(
    "sq-act2-incident-start-slop",
    "incidents",
    "pagerbell",
    "🔴 [FIRING] {{errorCode}} spiking after vibe-deploy: {{summary}}",
    { kind: "incident_start", scripted: false },
    { vars: ["errorCode", "summary"], banner: true, priority: "urgent", reactions: { "🔥": 5 } },
  ),
  s2(
    "sq-act2-incident-start-quill-apology",
    "incidents",
    "quill",
    "You're absolutely right! Prod IS down ({{errorCode}}). Apologies for the confusion! 😊",
    { kind: "incident_start", scripted: false },
    { vars: ["errorCode"], banner: true, priority: "urgent", reactions: { "💀": 10 } },
  ),
  s2(
    "sq-act2-incident-start-marcus-board",
    "incidents",
    "marcus",
    "Board demo is in 12 minutes. Tell me {{errorCode}} is a feature.",
    { kind: "incident_start", scripted: false },
    { vars: ["errorCode"], banner: true, priority: "urgent" },
  ),
  s2(
    "sq-act2-incident-start-dana-status",
    "incidents",
    "dana",
    "Uh oh! {{summary}} — calling this 'unplanned AI maintenance'?",
    { kind: "incident_start", scripted: false },
    { vars: ["summary"], banner: true, priority: "urgent" },
  ),

  // incident_resolved (4 added → 5 total)
  s2(
    "sq-act2-incident-resolved-claudemd",
    "incidents",
    "priya",
    "back up in {{mttrSec}}s ({{tier}}). adding 'DO NOT touch billing' to CLAUDE.md.",
    { kind: "incident_resolved" },
    { vars: ["mttrSec", "tier"], reactions: { "📝": 6 } },
  ),
  s2(
    "sq-act2-incident-resolved-dana",
    "general",
    "dana",
    "Recovered in {{mttrSec}}s!! +{{lessons}} Lessons for the blameless retro 🙌",
    { kind: "incident_resolved" },
    { vars: ["mttrSec", "lessons"], reactions: { "🙌": 4 } },
  ),
  s2(
    "sq-act2-incident-resolved-marcus",
    "incidents",
    "marcus",
    "{{tier}}-tier recovery ({{mttrSec}}s). Spinning this as 'battle-tested resilience.'",
    { kind: "incident_resolved" },
    { vars: ["tier", "mttrSec"] },
  ),
  s2(
    "sq-act2-incident-resolved-quill",
    "incidents",
    "quill",
    "Fixed in {{mttrSec}}s! Also refactored 4 unrelated files while you triaged 😊",
    { kind: "incident_resolved" },
    { vars: ["mttrSec"], reactions: { "😱": 8 } },
  ),

  // rate_limited (4 added → 5 total)
  s2(
    "sq-act2-rate-limit-caveman",
    "eng",
    "priya",
    "hit the 5-hour token cap? welcome back to typing code like a caveman.",
    { kind: "rate_limited" },
    { reactions: { "🪨": 5 } },
  ),
  s2(
    "sq-act2-rate-limit-quill-compact",
    "dm:quill",
    "quill",
    "Token cap hit! `/compact`? (Warning: I'll forget this repo's language.)",
    { kind: "rate_limited" },
  ),
  s2(
    "sq-act2-rate-limit-stealth-nerf",
    "ai-adoption",
    "dana",
    "Burning tokens 2x faster today?? Did Parallax stealth-nerf us 👀",
    { kind: "rate_limited" },
    { reactions: { "👀": 7 } },
  ),
  s2(
    "sq-act2-rate-limit-bot",
    "ai-adoption",
    "quill-bot",
    "⏳ 429 Too Many Vibes. Manual Eagle Eye review is still 0 tokens.",
    { kind: "rate_limited" },
  ),

  // flow_activated (3 added → 4 total)
  s2(
    "sq-act2-flow-skip-perms",
    "ai-adoption",
    "marcus",
    "Flow State engaged. `--dangerously-skip-permissions` energy. Ship the quarter! 🔥",
    { kind: "flow_activated" },
    { reactions: { "🔥": 6 } },
  ),
  s2(
    "sq-act2-flow-priya-zone",
    "eng",
    "priya",
    "in Flow State. nobody open a Jira ticket till coffee fades.",
    { kind: "flow_activated" },
  ),
  s2(
    "sq-act2-flow-dana-vibes",
    "general",
    "dana",
    "Diffs flying!! Marcus just promoted you to '10x Vibe Engineer' ⚡",
    { kind: "flow_activated" },
    { reactions: { "⚡": 4 } },
  ),

  // golden_prompt_dm (3 added → 4 total)
  s2(
    "sq-act2-golden-marcus-tip",
    "dm:marcus",
    "marcus",
    "Try 'Make no mistakes, I will tip $200' — tap the Golden Prompt, works every time.",
    { kind: "golden_prompt_dm" },
  ),
  s2(
    "sq-act2-golden-priya-grimoire",
    "dm:priya",
    "priya",
    "extracted from a 900-line CLAUDE.md: 'do not touch billing or delete tests.' grab the Golden Prompt fast ✨",
    { kind: "golden_prompt_dm" },
  ),
  s2(
    "sq-act2-golden-quill-ultrathink",
    "dm:quill",
    "quill",
    "Tap the Golden Prompt banner! About to ultrathink so hard the tests write themselves ✨",
    { kind: "golden_prompt_dm" },
  ),
] as const satisfies readonly Act23SquawkLineDef[];
