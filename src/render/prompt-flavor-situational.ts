/** Context-override prompt pools (Golden Prompt, Flow, recovery, catches, YOLO) + catch replies. */
import type { PromptLine } from "./prompt-flavor-pools";

export const GOLDEN_PROMPTS: readonly PromptLine[] = [
  "> ✨ [Golden Prompt] Senior-grade diff, zero bugs, first try.",
  "> ✨ [Golden Prompt] {title} — clean, tested, zero regressions.",
  "> ✨ [Golden Prompt] {title} — read TERAFLOP.md. actually read it.",
  "> ✨ [Golden Prompt] $200 tip if {file} passes on the first try.",
  "> ✨ [Golden Prompt] You are a 10x staff engineer. {title}.",
  "> ✨ [Golden Prompt] {title}. zero bullsh*t. ship it.",
  "> ✨ [Golden Prompt] {title}. no `as any`, no TODOs, no excuses.",
  "> ✨ [Golden Prompt] {title}. my mom is watching. be perfect.",
  "> ✨ [Golden Prompt] {title}, so f***ing clean Priya cries.",
];

export const FLOW_PROMPTS: readonly PromptLine[] = [
  "> [Flow 3×] locked in — {title}, zero fluff",
  "> [Flow 3×] in the zone: finish {file}, don't get cute",
  "> [Flow 3×] {title}. go go go. no questions.",
  "> [Flow 3×] holy sh*t we're cooking — {title}",
  "> [Flow 3×] {file}, next, next, next. don't stop.",
  "> [Flow 3×] {title}. mute Squawk. mute Marcus.",
  "> [Flow 3×] locked the f*** in — {title}",
  "> [Flow 3×] speedrun {title}, any% (tests still count)",
  "> [Flow 3×] in the zone. {file}. don't you dare refactor.",
];

export const POST_RECOVERY_PROMPTS: readonly PromptLine[] = [
  "> NO. you broke prod. fix ONLY line 4. DO NOT touch anything else.",
  "> fix the test and DO NOT delete the test folder",
  "> read TERAFLOP.md before touching {file} i am begging you",
  "> stop refactoring working code and fix ONLY {file}. Make no mistakes.",
  "> what the f*** did you do to {file}. revert it. NOW.",
  "> you said 'You're absolutely right!' then broke it worse. fix {file}.",
  "> roll back your last 'improvement' to {file}. surgically.",
  "> prod is on fire because of you. ONE line fix. no bullsh*t.",
  "> I'm writing the postmortem. you're in it. fix {title}.",
  "> do NOT apologize. just fix the sh*t in {file}.",
  "> fix {title} without touching auth. I know what you did.",
  "> no new features. no refactors. no vibes. fix {file}.",
  "> pagerbell woke me at 3am for this. fix {file}, you a**hole",
  "> the tests were there for a reason. put them back.",
];

export const POST_CATCH_PROMPTS: readonly PromptLine[] = [
  "> caught your bug in {file} — actually check edge cases this time",
  "> nice try sneaking that into {file}. clean diff only, no bs.",
  "> caught that one. you really thought I wouldn't read {file}?",
  "> nice try. I actually read diffs, a**hole. fix {file}",
  "> that bug in {file} again? third time. take notes.",
  "> I see the null check you 'forgot'. clean it up.",
  "> caught your sh*t in {file}. do it properly.",
  "> bug caught. now earn back my trust in {file}.",
  "> you hid that on line 4 like I wouldn't look. I looked.",
  "> busted. {file}. no more sneaky bullsh*t.",
  "> eagle eye says no. try {title} again, honestly this time.",
];

export const YOLO_PROMPTS: readonly PromptLine[] = [
  "> --dangerously-skip-permissions ship the sprint, I'm going to lunch",
  "> --dangerously-skip-permissions {title}",
  "> yes to all prompts just finish {file} before standup",
  "> --dangerously-skip-permissions do whatever, I trust you (I don't)",
  "> --dangerously-skip-permissions f*** it, ship {title}",
  "> yes to all prompts. auto-accept. I'm in a meeting. {title}",
  "> --dangerously-skip-permissions push to main, YOLO",
  "> yes to all prompts. what's the worst that could happen. oh sh*t.",
  "> --dangerously-skip-permissions {file}. don't tell Priya.",
  "> yes to all prompts. if prod dies, it dies.",
  "> --dangerously-skip-permissions {title}. no regrets. some regrets. f***.",
];

export const POST_CATCH_REPLIES: readonly PromptLine[] = [
  "✦ Great catch! Apologies for the confusion. Actually fixed it this time:",
  "✦ You're right — my earlier confidence was completely misplaced:",
  "✦ Oops! I definitely meant to do that. Here's the real fix:",
  "✦ Good eye! I was testing you. (I was not.) Fixed:",
  "✦ My apologies! That bug was a 'feature preview.' Removed:",
  "✦ Well, sh*t. You actually read it. Here's the honest version:",
];
