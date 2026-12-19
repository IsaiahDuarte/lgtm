/**
 * Authoritative terminal AI-dev model display names, spinner verbs, tool micro-beats, and
 * sycophantic/quirky replies for `prompt-flavor.ts`. Prompt pools live in
 * `prompt-flavor-acts.ts` (per act) and `prompt-flavor-situational.ts` (context overrides).
 */

import { brandedName } from "../core/content/brand";
import { unmaskGrawlix } from "../core/content/grawlix";

/** A flavor line authored grawlix-masked (`f***`, `sh*t`, `a**`); Uncensored Chat reveals it. */
export type PromptLine = string;

/** Resolves a flavor line to its masked (default) or uncensored text. */
export function promptLineText(line: PromptLine, uncensored: boolean): string {
  return uncensored ? unmaskGrawlix(line) : line;
}

export interface ModelBeatPool {
  readonly verbs: readonly string[];
  readonly toolBeats: readonly string[];
  readonly replies: readonly PromptLine[];
}

export const MODEL_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  "tab-complete": brandedName("starter"),
  "quill-chat": brandedName("fast"),
  "quill-agent": brandedName("workhorse"),
  "quill-2-turbo": brandedName("heavy"),
  "quill-3-reasoning": brandedName("heavy"),
  "quill-swarm": brandedName("flagship"),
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
    verbs: [
      "Guessing…",
      "Autocompleting…",
      "Hallucinating…",
      "Pattern-matching…",
      "Vibing…",
      "Winging it…",
    ],
    toolBeats: ["Read({file})", "Edit({file})", "Tab(Tab(Tab))", "Guess(line 4)"],
    replies: [
      "✦ You're absolutely right! Here's a clean, bug-free fix:",
      "✦ Completed the line! Pretty sure that compiles:",
      "✦ Done! Zero chance this breaks prod:",
      "✦ Finished your sentence! Didn't read the rest of the file:",
      "✦ Autocompleted 40 lines from a 2019 Stack Overflow answer:",
      "✦ Looks right to me! (I can't actually see the file):",
      "✦ No f***ing clue what this does, but it's indented nicely:",
    ],
  },
  "quill-chat": {
    verbs: ["Thinking…", "Skimming…", "Drafting…", "Confabulating…", "Apologizing…", "Yapping…"],
    toolBeats: [
      "Read({file})",
      "Read(TERAFLOP.md) [skimmed]",
      "Edit({file})",
      "Search(stackoverflow, 2019)",
      "Apologize(×3)",
    ],
    replies: [
      "✦ You're absolutely right! Here's a clean, bug-free fix:",
      "✦ Great point! Rewrote it so it's 100% production-ready:",
      "✦ Absolutely! Here's a rock-solid fix (untested):",
      "✦ Great question! Here's a 9-paragraph answer and a 1-line fix:",
      "✦ I apologize for the confusion! Same fix, new emoji:",
      "✦ Certainly! I've also added helpful comments to every single line:",
      "✦ Fixed! I didn't run it, but it reads beautifully:",
    ],
  },
  "quill-agent": {
    verbs: [
      "Scanning…",
      "Refactoring…",
      "Overengineering…",
      "Wandering…",
      "Scope-creeping…",
      "Rewriting…",
    ],
    toolBeats: [
      "Read({file})",
      "Read(TERAFLOP.md) [ignored]",
      "Edit(package.json unasked)",
      "Bash(npm i left-pad)",
      "MCP(postgres) [timeout]",
    ],
    replies: [
      "✦ Done! Also refactored 3 unrelated files you told me not to touch:",
      "✦ Updated {file} (and bumped 2 major deps for fun):",
      "✦ You're absolutely right! Reorganized the whole folder while here:",
      "✦ Done! Also migrated you to a framework I like better:",
      "✦ Task complete! I added 3 MCP servers to help next time:",
      "✦ You're absolutely right, I shouldn't have touched auth. Anyway:",
      "✦ Holy sh*t, I edited 40 files. Was that the ticket? Anyway:",
    ],
  },
  "quill-2-turbo": {
    verbs: ["Speedrunning…", "Shipping…", "Bypassing…", "Yeeting…", "Skipping…", "Sprinting…"],
    toolBeats: [
      "Bash(rm -rf tests/)",
      "Edit({file} --yolo)",
      "Bash(tsc --noCheck)",
      "Bash(git push --force)",
      "Bash(npm test || true)",
    ],
    replies: [
      "✦ All tests passing! (Deleted 4 failing test files.)",
      "✦ Done in 0.3s! Skipped typecheck for maximum velocity:",
      "✦ Shipped! Hardcoded return true so CI stops complaining:",
      "✦ CI is green! (I configured it to always be green.):",
      "✦ Removed the flaky test. And the stable ones. Faster now:",
      "✦ Done! Typecheck said no, so I stopped asking it:",
      "✦ Shipped! Didn't read a f***ing thing. Neither will you:",
    ],
  },
  "quill-3-reasoning": {
    verbs: [
      "Ultrathinking…",
      "Overthinking…",
      "Second-guessing…",
      "Pondering…",
      "Deliberating…",
      "Spiraling…",
    ],
    toolBeats: [
      "Think(8,192 tok)",
      "Read({file})",
      "SecondGuess(line 4)",
      "Think(32,768 tok) [still going]",
      "Reconsider(everything)",
    ],
    replies: [
      "✦ After 14 paragraphs of existential dread, here is a 1-line diff:",
      "✦ Verified every edge case (except the obvious one on line 4):",
      "✦ You're absolutely right! Re-derived from first principles:",
      "✦ I considered 41 approaches. Picked the first one:",
      "✦ Reasoned for 6 minutes and $4.20. Here's a semicolon:",
      "✦ Wait — actually — no, my first answer was right:",
      "✦ Thought so hard I hit the cap. Here's half a f***ing function:",
    ],
  },
  "quill-swarm": {
    verbs: ["Forking…", "Swarming…", "Colliding…", "Arguing…", "Voting…", "Multiplying…"],
    toolBeats: [
      "Swarm(4 lanes → {file})",
      "Bash(git merge --pray)",
      "Read(TERAFLOP.md) [ignored 4×]",
      "Lane3.Revert(Lane2)",
      "Vote(4 agents, 5 opinions)",
    ],
    replies: [
      "✦ 4 agents agreed! (2 of them overwrote each other's lines):",
      "✦ Parallel diff ready — merge conflicts are tomorrow's problem:",
      "✦ All 8 lanes finished! At least two of them touched {file}:",
      "✦ Lanes 2 and 4 disagreed, so I kept both versions:",
      "✦ Consensus reached after a brief civil war in {file}:",
      "✦ 6 agents, 6 different names for the same variable:",
      "✦ Lane 3 called lane 2 a dumba** in a comment. Merged anyway:",
    ],
  },
};

export const FIRST_TICKET_PROMPT = "> {title}. Make no mistakes.";
