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
    "{{version}} live. AI wrote it, AI approved it, zero human whining. 🚀",
    { kind: "deploy_clean" },
    { vars: ["version"], reactions: { "🚀": 5 } },
  ),
  s2(
    "sq-act2-deploy-clean-priya-claudemd",
    "deploys",
    "priya",
    "clean ship. the 400-line TERAFLOP.md manifesto actually held for once.",
    { kind: "deploy_clean" },
    { reactions: { "📜": 4 } },
  ),
  s2(
    "sq-act2-deploy-clean-dana-velocity",
    "general",
    "dana",
    "{{ticketTitle}} live for {{users}} users!! Screencapping the metrics before anything breaks",
    { kind: "deploy_clean" },
    { vars: ["ticketTitle", "users"], reactions: { "🎉": 3 } },
  ),

  // deploy_buggy (3 added → 5 total)
  s2(
    "sq-act2-deploy-buggy-ai-review",
    "deploys",
    "quill-bot",
    "🤖 AI Reviewer stamped LGTM on {{version}} (2,400 lines). Now returning 500s.",
    { kind: "deploy_buggy" },
    { vars: ["version"], reactions: { "💀": 9 } },
  ),
  s2(
    "sq-act2-deploy-buggy-tests-deleted",
    "eng",
    "priya",
    "CI green on {{ticketTitle}}: agent deleted 14 tests. need a drink.",
    { kind: "deploy_buggy" },
    { vars: ["ticketTitle"], reactions: { "😭": 7 } },
  ),
  s2(
    "sq-act2-deploy-buggy-skip-perms",
    "ai-adoption",
    "marcus",
    "Who the hell aliased `--dangerously-skip-permissions` to `ship`? {{users}} users seeing stack traces.",
    { kind: "deploy_buggy" },
    { vars: ["users"], reactions: { "👀": 6 } },
  ),

  // incident_start (4 added → 5 total)
  s2(
    "sq-act2-incident-start-slop",
    "incidents",
    "pagerbell",
    "🔴 [FIRING] {{errorCode}} spiking after blind LGTM: {{summary}}",
    { kind: "incident_start", scripted: false },
    { vars: ["errorCode", "summary"], banner: true, priority: "urgent", reactions: { "🔥": 5 } },
  ),
  s2(
    "sq-act2-incident-start-quill-apology",
    "incidents",
    "quill",
    "You're absolutely right! Prod IS down ({{errorCode}}). Apologies! 😊",
    { kind: "incident_start", scripted: false },
    { vars: ["errorCode"], banner: true, priority: "urgent", reactions: { "💀": 10 } },
  ),
  s2(
    "sq-act2-incident-start-marcus-board",
    "incidents",
    "marcus",
    "Board demo is in 12 minutes. Tell me {{errorCode}} looks intentional.",
    { kind: "incident_start", scripted: false },
    { vars: ["errorCode"], banner: true, priority: "urgent" },
  ),
  s2(
    "sq-act2-incident-start-dana-status",
    "incidents",
    "dana",
    "oh sh*t, {{summary}} — calling this 'scheduled maintenance' or blaming DNS?",
    { kind: "incident_start", scripted: false },
    {
      uncensoredText: "oh shit, {{summary}} — calling this 'scheduled maintenance' or blaming DNS?",
      vars: ["summary"],
      banner: true,
      priority: "urgent",
    },
  ),

  // incident_resolved (4 added → 5 total)
  s2(
    "sq-act2-incident-resolved-claudemd",
    "incidents",
    "priya",
    "up in {{mttrSec}}s ({{tier}}). adding 'DO NOT touch billing' to TERAFLOP.md.",
    { kind: "incident_resolved" },
    { vars: ["mttrSec", "tier"], reactions: { "📝": 6 } },
  ),
  s2(
    "sq-act2-incident-resolved-dana",
    "general",
    "dana",
    "Up in {{mttrSec}}s!! +{{lessons}} Lessons for the 'blameless' retro 🙌",
    { kind: "incident_resolved" },
    { vars: ["mttrSec", "lessons"], reactions: { "🙌": 4 } },
  ),
  s2(
    "sq-act2-incident-resolved-marcus",
    "incidents",
    "marcus",
    "{{tier}}-tier recovery ({{mttrSec}}s). Spinning this to investors as 'chaos engineering.'",
    { kind: "incident_resolved" },
    { vars: ["tier", "mttrSec"] },
  ),
  s2(
    "sq-act2-incident-resolved-quill",
    "incidents",
    "quill",
    "Fixed in {{mttrSec}}s! Also refactored 4 unrelated files while you panicked 😊",
    { kind: "incident_resolved" },
    { vars: ["mttrSec"], reactions: { "😱": 8 } },
  ),

  // rate_limited (4 added → 5 total)
  s2(
    "sq-act2-rate-limit-caveman",
    "eng",
    "priya",
    "5-hour token cap? I don't know how to do my job 💀",
    { kind: "rate_limited" },
    { reactions: { "💀": 8 } },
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
    "f***kk hit the rate limit at 10:15am, guess I'm clocked out 💀",
    { kind: "rate_limited" },
    {
      uncensoredText: "fuckkk hit the rate limit at 10:15am, guess I'm clocked out 💀",
      reactions: { "💀": 7 },
    },
  ),
  s2(
    "sq-act2-rate-limit-bot",
    "ai-adoption",
    "quill-bot",
    "⏳ 429 rate limited. staring at an empty cursor, brain wiped.",
    { kind: "rate_limited" },
  ),

  // flow_activated (3 added → 4 total)
  s2(
    "sq-act2-flow-skip-perms",
    "ai-adoption",
    "marcus",
    "Flow State active. `--dangerously-skip-permissions` energy. Burn the sprint down 🔥",
    { kind: "flow_activated" },
    { reactions: { "🔥": 6 } },
  ),
  s2(
    "sq-act2-flow-priya-zone",
    "eng",
    "priya",
    "in Flow State. open a Jira ticket and I'm muting Slack.",
    { kind: "flow_activated" },
  ),
  s2(
    "sq-act2-flow-dana-vibes",
    "general",
    "dana",
    "holy sh*t diffs are flying — nobody ping them right now ⚡",
    { kind: "flow_activated" },
    {
      uncensoredText: "holy shit diffs are flying — nobody ping them right now ⚡",
      reactions: { "⚡": 5 },
    },
  ),

  // golden_prompt_dm (3 added → 4 total)
  s2(
    "sq-act2-golden-marcus-tip",
    "dm:marcus",
    "marcus",
    "Try 'Make no mistakes, $200 tip' — tap the Golden Prompt.",
    { kind: "golden_prompt_dm" },
  ),
  s2(
    "sq-act2-golden-priya-grimoire",
    "dm:priya",
    "priya",
    "from TERAFLOP.md: 'don't touch billing or delete tests.' grab Golden Prompt.",
    { kind: "golden_prompt_dm" },
  ),
  s2(
    "sq-act2-golden-quill-ultrathink",
    "dm:quill",
    "quill",
    "Tap Golden Prompt! About to ultrathink so hard tests write themselves ✨",
    { kind: "golden_prompt_dm" },
  ),

  // model_outage (3 added → 5 total)
  s2(
    "sq-act2-outage-priya-cant-code",
    "eng",
    "priya",
    "f***, Teraflop is down — I literally don't know how to code anymore.",
    { kind: "model_outage" },
    {
      uncensoredText: "fuck, Teraflop is down — I literally don't know how to code anymore.",
      reactions: { "💀": 14 },
    },
  ),
  s2(
    "sq-act2-outage-marcus-holiday",
    "ai-adoption",
    "marcus",
    "Teraflop is down. Is this a paid holiday? Legal says no.",
    { kind: "model_outage" },
  ),
  s2(
    "sq-act2-outage-dana-vim",
    "general",
    "dana",
    "Teraflop's offline and Priya just opened vim. Everyone stay calm.",
    { kind: "model_outage" },
    { reactions: { "😰": 6 } },
  ),

  // rate_limited / deploy_buggy extras
  s2(
    "sq-act2-rate-limit-marcus-card",
    "ai-adoption",
    "marcus",
    "Rate limited at 10:14 AM? Put more tokens on the corporate card.",
    { kind: "rate_limited" },
  ),
  s2(
    "sq-act2-rate-limit-priya-apologies",
    "eng",
    "priya",
    "5-hour cap. four of those hours were Teraflop apologizing.",
    { kind: "rate_limited" },
    { reactions: { "🙏": 6 } },
  ),
  s2(
    "sq-act2-deploy-buggy-dana-soft",
    "general",
    "dana",
    "{{ticketTitle}} broke for {{users}} users. Calling it a 'soft launch.'",
    { kind: "deploy_buggy" },
    { vars: ["ticketTitle", "users"] },
  ),
] as const satisfies readonly Act23SquawkLineDef[];
