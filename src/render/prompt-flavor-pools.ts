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
    verbs: ["Guessing…", "Autocompleting…", "Hallucinating…"],
    toolBeats: ["Read({file})", "Edit({file})"],
    replies: [
      "✦ You're absolutely right! Here's a clean, bug-free fix:",
      "✦ Completed the line! Pretty sure that compiles:",
      "✦ Done! Zero chance this breaks prod:",
    ],
  },
  "quill-chat": {
    verbs: ["Thinking…", "Skimming…", "Drafting…", "Confabulating…"],
    toolBeats: ["Read({file})", "Read(CLAUDE.md) [skimmed]", "Edit({file})"],
    replies: [
      "✦ You're absolutely right! Here's a clean, bug-free fix:",
      "✦ Great point! Rewrote it so it's 100% production-ready:",
      "✦ Absolutely! Here's a rock-solid fix (untested):",
    ],
  },
  "quill-agent": {
    verbs: ["Scanning…", "Refactoring…", "Overengineering…"],
    toolBeats: ["Read({file})", "Read(CLAUDE.md) [ignored]", "Edit(package.json unasked)"],
    replies: [
      "✦ Done! Also refactored 3 unrelated files you told me not to touch:",
      "✦ Updated {file} (and bumped 2 major deps for fun):",
      "✦ You're absolutely right! Reorganized the whole folder while here:",
    ],
  },
  "quill-2-turbo": {
    verbs: ["Speedrunning…", "Shipping…", "Bypassing…"],
    toolBeats: ["Bash(rm -rf tests/)", "Edit({file} --yolo)", "Bash(tsc --noCheck)"],
    replies: [
      "✦ All tests passing! (Deleted 4 failing test files.)",
      "✦ Done in 0.3s! Skipped typecheck for maximum velocity:",
      "✦ Shipped! Hardcoded return true so CI stops complaining:",
    ],
  },
  "quill-3-reasoning": {
    verbs: ["Ultrathinking…", "Overthinking…", "Second-guessing…"],
    toolBeats: ["Think(8,192 tok)", "Read({file})", "SecondGuess(line 4)"],
    replies: [
      "✦ After 14 paragraphs of existential dread, here is a 1-line diff:",
      "✦ Verified every edge case (except the obvious one on line 4):",
      "✦ You're absolutely right! Re-derived from first principles:",
    ],
  },
  "quill-swarm": {
    verbs: ["Forking…", "Swarming…", "Colliding…"],
    toolBeats: [
      "Swarm(4 lanes → {file})",
      "Bash(git merge --pray)",
      "Read(CLAUDE.md) [ignored 4×]",
    ],
    replies: [
      "✦ 4 agents agreed! (2 of them overwrote each other's lines):",
      "✦ Parallel diff ready — merge conflicts are tomorrow's problem:",
      "✦ All 8 lanes finished! At least two of them touched {file}:",
    ],
  },
};

export const FIRST_TICKET_PROMPT = "> {title}. Make no mistakes.";

export const GOLDEN_PROMPTS: readonly string[] = [
  "> ✨ [Golden Prompt] Senior-grade diff, zero bugs, first try.",
  "> ✨ [Golden Prompt] {title} — clean, tested, zero regressions.",
];

export const FLOW_PROMPTS: readonly string[] = [
  "> [Flow 3×] locked in — {title}, zero fluff",
  "> [Flow 3×] in the zone: finish {file}, don't get cute",
];

export const POST_RECOVERY_PROMPTS: readonly string[] = [
  "> NO. you broke prod. fix ONLY line 4. DO NOT touch anything else.",
  "> fix the test and DO NOT delete the test folder",
  "> read CLAUDE.md before touching {file} i am begging you",
  "> stop refactoring working code and fix ONLY {file}. Make no mistakes.",
];

export const POST_CATCH_PROMPTS: readonly string[] = [
  "> caught your bug in {file} — actually check edge cases this time",
  "> nice try sneaking that into {file}. clean diff only, no bs.",
];

export const YOLO_PROMPTS: readonly string[] = [
  "> --dangerously-skip-permissions ship the sprint, I'm going to lunch",
  "> --dangerously-skip-permissions {title}",
  "> yes to all prompts just finish {file} before standup",
];

export const ACT1_PROMPTS: readonly string[] = [
  "> {title}. Make no mistakes.",
  "> bro plz just work i have standup in 3 mins",
  "> write clean TS or I'm cancelling the Pro plan",
  "> fix {file} and DO NOT touch anything else",
  "> {title} — keep it simple, zero new deps",
  "> implement {title} for real, no TODOs or lazy stubs",
];

export const ACT2_PROMPTS: readonly string[] = [
  "> /compact then finish payouts before Marcus asks",
  "> --dangerously-skip-permissions {title}",
  "> ultrathink: why is prod returning haikus instead of JSON",
  "> make CI green. DO NOT delete the tests.",
  "> {title} — read CLAUDE.md first, I'm not joking",
  "> ship {title} without waking me up at 3am",
];

export const ACT3_PROMPTS: readonly string[] = [
  "> zero `as any`, real tests, don't touch unrelated files",
  "> 4 lanes, DO NOT edit the same file (they definitely will)",
  "> ultrathink: {title} before I hit the 5-hour cap",
  "> /compact — don't forget the whole repo again, we're in TypeScript",
  "> {title} — write it like Priya is reviewing every line",
];

export const POST_CATCH_REPLIES: readonly string[] = [
  "✦ Great catch! Apologies for the confusion. Actually fixed it this time:",
  "✦ You're right — my earlier confidence was completely misplaced:",
];
