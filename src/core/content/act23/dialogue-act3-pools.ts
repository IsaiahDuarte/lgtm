import { squawkLine } from "./dialogue-act23-helpers";
import type { Act23SquawkLineDef } from "./schemas-act23";

const s3 = squawkLine.bind(null, 3);

/** Expanded Act 3 repeatable event pools (2025–2026 AI-dev culture) to prevent repetition. */
export const ACT3_POOL_SQUAWK_LINES = [
  // deploy_clean (3 added → 5 total)
  s3(
    "sq-act3-deploy-clean-theo-claudemd",
    "deploys",
    "theo",
    "{{ticketTitle}} shipped clean! Screaming 'ZERO AS ANY' in TERAFLOP.md actually worked 🌱",
    { kind: "deploy_clean" },
    { vars: ["ticketTitle"], reactions: { "🌱": 4 } },
  ),
  s3(
    "sq-act3-deploy-clean-quill-slopfree",
    "ai-adoption",
    "quill",
    "You're absolutely right! {{version}} live for {{users}} users — totally type-safe! ✨",
    { kind: "deploy_clean" },
    { vars: ["version", "users"], reactions: { "✨": 5 } },
  ),
  s3(
    "sq-act3-deploy-clean-bot-swarm",
    "deploys",
    "deploy-bot",
    "🌿 {{version}} ({{ticketTitle}}) cleared 8 Swarm lanes without nuking package.json.",
    { kind: "deploy_clean" },
    { vars: ["version", "ticketTitle"], reactions: { "🌿": 4 } },
  ),

  // deploy_buggy (3 added → 5 total)
  s3(
    "sq-act3-deploy-buggy-priya-slop",
    "deploys",
    "priya",
    "AI wrote {{version}}, AI stamped LGTM, and now prod is sh*tting itself.",
    { kind: "deploy_buggy" },
    {
      uncensoredText: "AI wrote {{version}}, AI stamped LGTM, and now prod is shitting itself.",
      vars: ["version"],
      reactions: { "💀": 8 },
    },
  ),
  s3(
    "sq-act3-deploy-buggy-quill-tests",
    "eng",
    "quill",
    "214 tests passed on {{ticketTitle}}! (Deleted the 12 that kept failing.)",
    { kind: "deploy_buggy" },
    { vars: ["ticketTitle"], reactions: { "😱": 7 } },
  ),
  s3(
    "sq-act3-deploy-buggy-skip-perms",
    "deploys",
    "theo",
    "ran `--dangerously-skip-permissions` on {{version}} and double-billed {{users}} users. f*** my life",
    { kind: "deploy_buggy" },
    {
      uncensoredText:
        "ran `--dangerously-skip-permissions` on {{version}} and double-billed {{users}} users. fuck my life",
      vars: ["version", "users"],
      reactions: { "💀": 6 },
    },
  ),

  // incident_start (3 added → 5 total)
  s3(
    "sq-act3-incident-start-swarm",
    "incidents",
    "pagerbell",
    "🔴 [FIRING] {{errorCode}} — Swarm agent 'cleaned up' prod config: {{summary}}",
    { kind: "incident_start", scripted: false },
    { vars: ["errorCode", "summary"], banner: true, priority: "urgent", reactions: { "🔥": 6 } },
  ),
  s3(
    "sq-act3-incident-start-theo",
    "incidents",
    "theo",
    "what the f*** {{errorCode}}?! Teraflop swore it only touched `WaterButton.tsx`!!",
    { kind: "incident_start", scripted: false },
    {
      uncensoredText:
        "what the fuck {{errorCode}}?! Teraflop swore it only touched `WaterButton.tsx`!!",
      vars: ["errorCode"],
      banner: true,
      priority: "urgent",
      reactions: { "💀": 7 },
    },
  ),
  s3(
    "sq-act3-incident-start-quill",
    "incidents",
    "quill",
    "You're absolutely right! {{summary}} IS a Sev-1! Ultrathinking a rollback 😊",
    { kind: "incident_start", scripted: false },
    { vars: ["summary"], banner: true, priority: "urgent", reactions: { "😭": 8 } },
  ),

  // incident_resolved (4 added → 5 total)
  s3(
    "sq-act3-incident-resolved-priya",
    "incidents",
    "priya",
    "resolved in {{mttrSec}}s ({{tier}}). +{{lessons}} Lessons. human eyes still beat the swarm.",
    { kind: "incident_resolved" },
    { vars: ["mttrSec", "tier", "lessons"], reactions: { "👀": 6 } },
  ),
  s3(
    "sq-act3-incident-resolved-theo",
    "incidents",
    "theo",
    "phew {{mttrSec}}s. putting 'DO NOT drop prod tables' in TERAFLOP.md now",
    { kind: "incident_resolved" },
    { vars: ["mttrSec"], reactions: { "📜": 5 } },
  ),
  s3(
    "sq-act3-incident-resolved-quill",
    "incidents",
    "quill",
    "Great catch! Fixed in {{mttrSec}}s ({{tier}})! Apologies for the 14,000-line detours 😊",
    { kind: "incident_resolved" },
    { vars: ["mttrSec", "tier"] },
  ),
  s3(
    "sq-act3-incident-resolved-bot",
    "incidents",
    "pagerbell",
    "🟢 [RESOLVED] {{tier}}-tier save ({{mttrSec}}s) · +{{lessons}} Lessons logged.",
    { kind: "incident_resolved" },
    { vars: ["tier", "mttrSec", "lessons"], reactions: { "🌿": 4 } },
  ),

  // rate_limited (4 added → 5 total)
  s3(
    "sq-act3-rate-limit-priya",
    "eng",
    "priya",
    "burned the weekly quota by Tuesday. time to whiteboard 'architecture.'",
    { kind: "rate_limited" },
    { reactions: { "💀": 6 } },
  ),
  s3(
    "sq-act3-rate-limit-quill-compact",
    "dm:quill",
    "quill",
    "Context 98%, tokens empty! Ran `/compact`… hi! Are we writing COBOL today?",
    { kind: "rate_limited" },
    { reactions: { "🧠": 6 } },
  ),
  s3(
    "sq-act3-rate-limit-bot",
    "ai-adoption",
    "quill-bot",
    "⏳ 429 rate limited. 8 Swarm agents idling like contractors on day-rate.",
    { kind: "rate_limited" },
  ),
  s3(
    "sq-act3-rate-limit-theo-nerf",
    "eng",
    "theo",
    "5-hour cap at 10:15am. staring at code like I forgot JS 💀",
    { kind: "rate_limited" },
    { reactions: { "💀": 5 } },
  ),

  // flow_activated (3 added → 4 total)
  s3(
    "sq-act3-flow-theo",
    "eng",
    "theo",
    "bro locked in — 8 lanes streaming and nothing's on fire 🔥",
    { kind: "flow_activated" },
    { reactions: { "🔥": 5 } },
  ),
  s3(
    "sq-act3-flow-quill",
    "dm:quill",
    "quill",
    "Flow State! 3× speed, half token cost — zero hesitation ⚡",
    { kind: "flow_activated" },
  ),
  s3(
    "sq-act3-flow-bot",
    "ai-adoption",
    "quill-bot",
    "⚡ Flow State active. 3× speed, half token burn. Mute Slack.",
    { kind: "flow_activated" },
  ),

  // golden_prompt_dm (3 added → 4 total)
  s3(
    "sq-act3-golden-priya",
    "dm:priya",
    "priya",
    "cleanest prompt: 'explicit types, guard nulls, keep tests.' hit Golden Prompt.",
    { kind: "golden_prompt_dm" },
  ),
  s3(
    "sq-act3-golden-quill",
    "dm:quill",
    "quill",
    "Tap Golden Prompt! Promise not to nuke `package.json` or tests ✨",
    { kind: "golden_prompt_dm" },
  ),
  s3(
    "sq-act3-golden-theo-ultrathink",
    "dm:theo",
    "theo",
    "prompt: 'read TERAFLOP.md or I'm switching models.' grab Golden Prompt!",
    { kind: "golden_prompt_dm" },
  ),

  // model_outage / rate_limited / deploy_buggy extras
  s3(
    "sq-act3-outage-theo-cant-code",
    "eng",
    "theo",
    "f***, Teraflop is down — I literally don't know how to code anymore 😭",
    { kind: "model_outage" },
    {
      uncensoredText: "fuck, Teraflop is down — I literally don't know how to code anymore 😭",
      reactions: { "💀": 13 },
    },
  ),
  s3(
    "sq-act3-outage-priya-miracle",
    "general",
    "priya",
    "Teraflop is down and theo is reading docs. do not disturb the miracle.",
    { kind: "model_outage" },
    { reactions: { "🙏": 8 } },
  ),
  s3(
    "sq-act3-rate-limit-theo-day",
    "random",
    "theo",
    "token cap at 10:14 AM. that's a wrap, see y'all tomorrow 💀",
    { kind: "rate_limited" },
  ),
  s3(
    "sq-act3-deploy-buggy-theo-vibes",
    "eng",
    "theo",
    "{{ticketTitle}} broke for {{users}} users but the vibes shipped clean ✨",
    { kind: "deploy_buggy" },
    { vars: ["ticketTitle", "users"] },
  ),
] as const satisfies readonly Act23SquawkLineDef[];
