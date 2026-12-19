import type { PromptStance } from "../../state-v6";

/** Static metadata and echo lines for a Prompt Strategy Card stance. */
export interface PromptStanceDef {
  readonly stance: PromptStance;
  readonly label: string;
  readonly shortLabel: string;
  readonly effect: string;
  readonly costText: string;
  readonly iconId: string;
  readonly echoLines: readonly string[];
}

const STANDARD_STANCE: PromptStanceDef = {
  stance: "standard",
  label: "Standard",
  shortLabel: "STD",
  effect: "Balanced",
  costText: "1× tokens",
  iconId: "prompt",
  echoLines: [
    "> implement the ticket cleanly",
    "> write the next change",
    "> keep it idiomatic and concise",
  ],
};

/** All 4 prompt stances in cycle order (Standard -> Careful -> ULTRATHINK -> YOLO). */
export const PROMPT_STANCES: readonly PromptStanceDef[] = [
  STANDARD_STANCE,
  {
    stance: "careful",
    label: "Careful",
    shortLabel: "CAREFUL",
    effect: "−35% bugs · slower",
    costText: "1× tokens",
    iconId: "stance-careful",
    echoLines: [
      "> make no mistakes. check every edge case twice.",
      "> verify nullability before touching prod.",
      "> write defensive code like Priya is watching.",
      "> pause and check types before emitting a diff.",
      "> zero shortcuts. keep tests green.",
      "> double-check invariants, no clever one-liners.",
      "> handle errors explicitly; no silent catches.",
      "> treat every input as hostile user data.",
    ],
  },
  {
    stance: "ultra",
    label: "ULTRATHINK",
    shortLabel: "ULTRA",
    effect: "+1 credit · +8% crit",
    costText: "2× tokens",
    iconId: "stance-ultra",
    echoLines: [
      "> ultrathink. take your time. (we're paying per token)",
      "> engage maximum reasoning depth; finance can wait.",
      "> think in 4D TypeScript and compress the whole diff.",
      "> burn the token budget, nail the architecture.",
      "> simulate three refactors in your head and emit the best one.",
      "> go galaxy-brain on this hunk. make it count.",
      "> full context window, zero mercy on boilerplate.",
      "> channel a staff engineer on their third espresso.",
    ],
  },
  {
    stance: "yolo",
    label: "YOLO Prompt",
    shortLabel: "YOLO",
    effect: "Fast · +35% cash · +50% bugs",
    costText: "+debt",
    iconId: "stance-yolo",
    echoLines: [
      "> just ship it",
      "> speed over perfection. prod is our staging env.",
      "> first draft is final draft. go go go.",
      "> skip the ceremony, emit the diff immediately.",
      "> move fast and let telemetry sort it out.",
      "> no hesitation, vibes only, commit on sight.",
      "> ship before standup ends.",
      "> who needs guardrails when you have velocity?",
    ],
  },
];

const STANCE_MAP: ReadonlyMap<PromptStance, PromptStanceDef> = new Map(
  PROMPT_STANCES.map((def) => [def.stance, def]),
);

/** Resolves metadata and echo pool for a PromptStance. */
export function getPromptStanceDef(stance: PromptStance): PromptStanceDef {
  return STANCE_MAP.get(stance) ?? STANDARD_STANCE;
}
