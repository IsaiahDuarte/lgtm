import type { HunkTemplateLine } from "./schemas";

/** Builds an added (`+`) diff line for a hunk template. */
export function add(text: string): HunkTemplateLine {
  return { kind: "add", text };
}

/** Builds an unchanged context diff line for a hunk template. */
export function ctx(text: string): HunkTemplateLine {
  return { kind: "context", text };
}
