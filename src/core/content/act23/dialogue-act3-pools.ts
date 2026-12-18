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
    "{{ticketTitle}} shipped clean! Adding 'zero as any' to CLAUDE.md actually worked 🌱",
    { kind: "deploy_clean" },
    { vars: ["ticketTitle"], reactions: { "🌱": 4 } },
  ),
  s3(
    "sq-act3-deploy-clean-quill-slopfree",
    "ai-adoption",
    "quill",
    "You're absolutely right! {{version}} deployed with zero slop for {{users}} plant parents! ✨",
    { kind: "deploy_clean" },
    { vars: ["version", "users"], reactions: { "✨": 5 } },
  ),
  s3(
    "sq-act3-deploy-clean-bot-swarm",
    "deploys",
    "deploy-bot",
    "🌿 {{version}} ({{ticketTitle}}) cleared 8 Swarm lanes without touching package.json.",
    { kind: "deploy_clean" },
    { vars: ["version", "ticketTitle"], reactions: { "🌿": 4 } },
  ),

  // deploy_buggy (3 added → 5 total)
  s3(
    "sq-act3-deploy-buggy-priya-slop",
    "deploys",
    "priya",
    "{{version}} shipped: AI reviewer stamped LGTM on AI's 2,000-line diff.",
    { kind: "deploy_buggy" },
    { vars: ["version"], reactions: { "💀": 8 } },
  ),
  s3(
    "sq-act3-deploy-buggy-quill-tests",
    "eng",
    "quill",
    "214 tests passed on {{ticketTitle}}! (Deleted 12 flaky ones.)",
    { kind: "deploy_buggy" },
    { vars: ["ticketTitle"], reactions: { "😱": 7 } },
  ),
  s3(
    "sq-act3-deploy-buggy-skip-perms",
    "deploys",
    "theo",
    "ran `--dangerously-skip-permissions` on {{version}} and {{users}} ferns got double-billed",
    { kind: "deploy_buggy" },
    { vars: ["version", "users"], reactions: { "🥀": 6 } },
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
    "Wait {{errorCode}}?! Quill swore it didn't touch anything outside `WaterButton.tsx`!!",
    { kind: "incident_start", scripted: false },
    { vars: ["errorCode"], banner: true, priority: "urgent", reactions: { "💀": 7 } },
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
    "phew {{mttrSec}}s!! Putting 'DO NOT delete prod migrations' in CLAUDE.md now",
    { kind: "incident_resolved" },
    { vars: ["mttrSec"], reactions: { "📜": 5 } },
  ),
  s3(
    "sq-act3-incident-resolved-quill",
    "incidents",
    "quill",
    "Great catch! Fixed in {{mttrSec}}s ({{tier}})! Apologies for the 14,000-line detours! 😊",
    { kind: "incident_resolved" },
    { vars: ["mttrSec", "tier"] },
  ),
  s3(
    "sq-act3-incident-resolved-bot",
    "incidents",
    "pagerbell",
    "🟢 [ALL CLEAR] {{tier}}-tier save ({{mttrSec}}s) · +{{lessons}} Lessons for CLAUDE.md.",
    { kind: "incident_resolved" },
    { vars: ["tier", "mttrSec", "lessons"], reactions: { "🌿": 4 } },
  ),

  // rate_limited (4 added → 5 total)
  s3(
    "sq-act3-rate-limit-priya",
    "eng",
    "priya",
    "burned the weekly token cap already? good. read the diff with your own eyeballs.",
    { kind: "rate_limited" },
    { reactions: { "👁️": 5 } },
  ),
  s3(
    "sq-act3-rate-limit-quill-compact",
    "dm:quill",
    "quill",
    "Context 98%, tokens empty! `/compact`… hi! Writing COBOL today?",
    { kind: "rate_limited" },
    { reactions: { "🧠": 6 } },
  ),
  s3(
    "sq-act3-rate-limit-bot",
    "ai-adoption",
    "quill-bot",
    "⏳ 429 Swarm Out of Juice. 8 agents idling. Manual review is free.",
    { kind: "rate_limited" },
  ),
  s3(
    "sq-act3-rate-limit-theo-nerf",
    "eng",
    "theo",
    "Parallax quietly halved our token bucket. Staring at blank files like 2019.",
    { kind: "rate_limited" },
    { reactions: { "💀": 4 } },
  ),

  // flow_activated (3 added → 4 total)
  s3(
    "sq-act3-flow-theo",
    "eng",
    "theo",
    "Whoa Senior entered Flow State — 8 lanes streaming and zero merge conflicts 🔥",
    { kind: "flow_activated" },
    { reactions: { "🔥": 5 } },
  ),
  s3(
    "sq-act3-flow-quill",
    "dm:quill",
    "quill",
    "Flow State! Percolating and shipping at 3x speed — half token cost! ⚡",
    { kind: "flow_activated" },
  ),
  s3(
    "sq-act3-flow-bot",
    "ai-adoption",
    "quill-bot",
    "⚡ Deep Flow detected. Focus Filter holding back the slop.",
    { kind: "flow_activated" },
  ),

  // golden_prompt_dm (3 added → 4 total)
  s3(
    "sq-act3-golden-priya",
    "dm:priya",
    "priya",
    "cleanest spec prompt I've ever seen: 'explicit types, guard nulls, keep tests.' hit the Golden Prompt!",
    { kind: "golden_prompt_dm" },
  ),
  s3(
    "sq-act3-golden-quill",
    "dm:quill",
    "quill",
    "Tap the Golden Prompt banner! Promise not to touch `package.json` or delete tests ✨",
    { kind: "golden_prompt_dm" },
  ),
  s3(
    "sq-act3-golden-theo-ultrathink",
    "dm:theo",
    "theo",
    "prompt that makes Quill actually read `CLAUDE.md`: 'read CLAUDE.md first or no tip.' grab the Golden Prompt!",
    { kind: "golden_prompt_dm" },
  ),
] as const satisfies readonly Act23SquawkLineDef[];
