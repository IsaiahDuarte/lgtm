/** Canonical grawlix masks used by authored copy, mapped to the word they hide. */
const GRAWLIX_WORDS: readonly (readonly [RegExp, string])[] = [
  [/f\*\*\*/g, "fuck"],
  [/sh\*t/g, "shit"],
  [/a\*\*/g, "ass"],
];

/** Reveals canonical grawlix (`f***`, `sh*t`, `a**`) for the Uncensored Chat preference. */
export function unmaskGrawlix(masked: string): string {
  let text = masked;
  for (const [pattern, word] of GRAWLIX_WORDS) text = text.replace(pattern, word);
  return text;
}
