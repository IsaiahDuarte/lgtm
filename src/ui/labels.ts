import type { CareerLevel } from "../core/domain-types";

/** Display label per career level (header row 2, perf review). */
export const CAREER_LABELS: Readonly<Record<CareerLevel, string>> = {
  junior: "Junior",
  mid: "Mid",
  senior: "Senior",
};

const MODEL_NAMES: Readonly<Record<string, string>> = {
  "tab-complete": "Tab-complete",
  "quill-chat": "Quill Chat",
};

/** Human model label (`quill-chat` → `Quill Chat`); unknown ids are title-cased word by word. */
export function formatModelName(modelId: string): string {
  const known = MODEL_NAMES[modelId];
  if (known) return known;
  return modelId
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
