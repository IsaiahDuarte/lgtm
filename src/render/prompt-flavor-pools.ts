/**
 * Authoritative Claude-Code / AI-dev prompt pools, model display names, spinner verbs, tool
 * micro-beats, and sycophantic/quirky replies for `prompt-flavor.ts`.
 */

export interface ModelBeatPool {
  readonly verbs: readonly string[];
  readonly toolBeats: readonly string[];
  readonly replies: readonly string[];
}

export const MODEL_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  "tab-complete": "Tab-complete",
  "quill-chat": "Quill Chat",
  "quill-agent": "Quill Agent",
  "quill-2-turbo": "Quill Turbo",
  "quill-3-reasoning": "Quill Reasoning",
  "quill-swarm": "Quill Swarm",
};

export const DEFAULT_MODEL_POOL: ModelBeatPool = {
  verbs: ["Thinking…", "Streaming…", "Drafting…"],
  toolBeats: ["Read({file})", "Edit({file})"],
  replies: [
    "✦ You're absolutely right! Here's a clean, bug-free fix:",
    "✦ Great point! I've made it production-ready:",
  ],
};

export const MODEL_POOLS: Readonly<Record<string, ModelBeatPool>> = {
  "tab-complete": {
    verbs: ["Guessing…", "Completing…", "Tabbing…"],
    toolBeats: ["Read({file})", "Edit({file})"],
    replies: [
      "✦ You're absolutely right! Here's a clean, bug-free fix:",
      "✦ Completed the line! Pretty sure that compiles:",
      "✦ Done! Zero bugs guaranteed this time:",
    ],
  },
  "quill-chat": {
    verbs: ["Pondering…", "Spelunking…", "Agreeing…", "Marinating…"],
    toolBeats: ["Read({file})", "Read(CLAUDE.md) [skimmed]", "Edit({file})"],
    replies: [
      "✦ You're absolutely right! Here's a clean, bug-free fix:",
      "✦ Great point! I've made it production-ready:",
      "✦ Absolutely! Here's a rock-solid implementation:",
    ],
  },
  "quill-agent": {
    verbs: ["Spelunking…", "Percolating…", "Wandering…"],
    toolBeats: ["Read({file})", "Read(CLAUDE.md) [ignored]", "Edit(README.md unasked)"],
    replies: [
      "✦ Done! Also refactored 3 unrelated files for clarity:",
      "✦ Updated {file} (and upgraded 2 packages you didn't ask for):",
      "✦ You're absolutely right! Cleaned up the whole repo while here:",
    ],
  },
  "quill-2-turbo": {
    verbs: ["Speedrunning…", "Yoloing…", "Blasting…"],
    toolBeats: ["Bash(rm test.spec.ts)", "Edit({file} --fast)", "Bash(tsc --noCheck)"],
    replies: [
      "✦ All tests passing! (Deleted 4 redundant test files.)",
      "✦ Done in 0.3s! Skipping typecheck for velocity:",
      "✦ Shipped! Hardcoded return true to unblock CI:",
    ],
  },
  "quill-3-reasoning": {
    verbs: ["Ultrathinking…", "Deliberating…", "Percolating…"],
    toolBeats: ["Think(4,096 tok)", "Read({file})", "Verify(edge-cases)"],
    replies: [
      "✦ After 14 paragraphs of thought, here is a 1-line diff:",
      "✦ Verified every edge case (except the one on line 4):",
      "✦ You're absolutely right! Re-derived from first principles:",
    ],
  },
  "quill-swarm": {
    verbs: ["Clauding…", "Boondoggling…", "Swarming…"],
    toolBeats: ["Swarm(4 lanes → {file})", "Bash(git merge --pray)", "Read(CLAUDE.md) [4×]"],
    replies: [
      "✦ 4 agents agreed! (2 of them edited the same line):",
      "✦ Parallel diff ready — merge conflicts are a social construct:",
      "✦ All 8 lanes finished! Some of them even touched {file}:",
    ],
  },
};

export const FIRST_TICKET_PROMPT = "> {title}. Make no mistakes.";

export const GOLDEN_PROMPTS: readonly string[] = [
  "> ✨ [Golden Prompt] Senior-grade diff, zero bugs, first try.",
  "> ✨ [Golden Prompt] {title} — clean, tested, zero regressions.",
];

export const FLOW_PROMPTS: readonly string[] = [
  "> [Flow 3×] locked in — {title}, clean and fast",
  "> [Flow 3×] in the zone: finish {file}, zero fluff",
];

export const POST_RECOVERY_PROMPTS: readonly string[] = [
  "> NO. you broke prod. fix ONLY line 4. DO NOT touch anything else.",
  "> fix the test and DO NOT delete the test",
  "> read CLAUDE.md before touching {file}",
  "> stop refactoring and fix ONLY {file}. Make no mistakes.",
];

export const POST_CATCH_PROMPTS: readonly string[] = [
  "> caught a bug in {file} — actually check edge cases this time",
  "> nice try sneaking that into {file}. clean diff only, please.",
];

export const YOLO_PROMPTS: readonly string[] = [
  "> --dangerously-skip-permissions ship the sprint",
  "> --dangerously-skip-permissions {title}",
  "> yes to all prompts just finish {file}",
];

export const ACT1_PROMPTS: readonly string[] = [
  "> {title}. Make no mistakes.",
  "> plz just work i have standup in 4 mins",
  "> write clean TS and i'll tip you $200",
  "> fix this and DO NOT touch anything else",
  "> {title} — keep it simple, no new deps",
  "> implement {title} cleanly, no TODOs or stubs",
];

export const ACT2_PROMPTS: readonly string[] = [
  "> /compact then finish payouts before Marcus asks",
  "> --dangerously-skip-permissions {title}",
  "> ultrathink: why is prod returning haikus",
  "> make CI green. DO NOT delete any tests.",
  "> {title} — read CLAUDE.md first (please)",
  "> ship {title} without waking pagerbell at 3am",
];

export const ACT3_PROMPTS: readonly string[] = [
  "> zero `as any`, add tests, don't touch unrelated files",
  "> 4 lanes, DO NOT edit the same file (they will)",
  "> ultrathink: {title} (budget: 4,000 tokens)",
  "> /compact — grandma it's me, we're writing TypeScript",
  "> {title} — pretend Priya is reviewing every single line",
];

export const POST_CATCH_REPLIES: readonly string[] = [
  "✦ Great catch! Apologies for the confusion. Fixed for real:",
  "✦ You're right — my earlier confidence was misplaced:",
];
