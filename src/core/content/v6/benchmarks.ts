import type { ModelId } from "../../domain-types";
import { brandedName, tierName } from "../brand";
import type { ModelTierRole } from "../schemas";

/** Single bar entry in a parody model benchmark chart. */
export interface BenchmarkBar {
  readonly label: string;
  readonly value: number;
  readonly isPreviousTier?: boolean;
  readonly isNewModel?: boolean;
  readonly breaksOut?: boolean;
}

/** Speed and Weight tier jump displayed below the chart (V7 §5.2). */
export interface BenchmarkDelta {
  readonly prevSpeedTokPerSec: number;
  readonly nextSpeedTokPerSec: number;
  readonly prevWeight: number;
  readonly nextWeight: number;
}

/** Parody benchmark chart payload shown when unlocking all 4 Teraflop tiers (V7 §5.2). */
export interface ModelBenchmarkDef {
  readonly modelId: ModelId;
  readonly role: Exclude<ModelTierRole, "starter">;
  readonly title: string;
  readonly benchmarkName: string;
  readonly yAxisCap: number;
  readonly bars: readonly BenchmarkBar[];
  readonly delta: BenchmarkDelta;
  readonly footnote: string;
  readonly summaryText: string;
}

/** Parody benchmark cards for Toaster, Workstation, Mainframe, and Megacluster (V7 §5.2). */
export const MODEL_BENCHMARKS: readonly ModelBenchmarkDef[] = [
  {
    modelId: "quill-chat",
    role: "fast",
    title: `Introducing ${brandedName("fast")}`,
    benchmarkName: "TypeRace-Bench (we raced ourselves)",
    yAxisCap: 100,
    bars: [
      { label: "Competitor A", value: 44 },
      { label: "Competitor B", value: 49 },
      { label: tierName("starter"), value: 56, isPreviousTier: true },
      { label: tierName("fast"), value: 131, isNewModel: true, breaksOut: true },
    ],
    delta: {
      prevSpeedTokPerSec: 7,
      nextSpeedTokPerSec: 46,
      prevWeight: 1,
      nextWeight: 1.1,
    },
    footnote: "*Competitors were asleep. We checked.",
    summaryText: `${brandedName("fast")} scores 131 percent, breaking the chart. Competitors score 44 and 49.`,
  },
  {
    modelId: "quill-agent",
    role: "workhorse",
    title: `Introducing ${brandedName("workhorse")}`,
    benchmarkName: "Agent-Arena Verified (we verified it)",
    yAxisCap: 100,
    bars: [
      { label: "Competitor A", value: 52 },
      { label: "Competitor B", value: 58 },
      { label: tierName("fast"), value: 64, isPreviousTier: true },
      { label: tierName("workhorse"), value: 140, isNewModel: true, breaksOut: true },
    ],
    delta: {
      prevSpeedTokPerSec: 46,
      nextSpeedTokPerSec: 123,
      prevWeight: 1.1,
      nextWeight: 2,
    },
    footnote: "*Ran unattended overnight. Shipped dark mode for the 404 page.",
    summaryText: `${brandedName("workhorse")} scores 140 percent, breaking the chart. Competitors score 52 and 58.`,
  },
  {
    modelId: "quill-3-reasoning",
    role: "heavy",
    title: `Introducing ${brandedName("heavy")}`,
    benchmarkName: "DeepThink-Hard (we thought about it)",
    yAxisCap: 100,
    bars: [
      { label: "Competitor A", value: 68 },
      { label: "Competitor B", value: 73 },
      { label: tierName("workhorse"), value: 78, isPreviousTier: true },
      { label: tierName("heavy"), value: 166, isNewModel: true, breaksOut: true },
    ],
    delta: {
      prevSpeedTokPerSec: 123,
      nextSpeedTokPerSec: 222,
      prevWeight: 2,
      nextWeight: 4,
    },
    footnote: '*Scored after 11 minutes of thinking about "hi".',
    summaryText: `${brandedName("heavy")} scores 166 percent, breaking the chart. Competitors score 68 and 73.`,
  },
  {
    modelId: "quill-swarm",
    role: "flagship",
    title: `Introducing ${brandedName("flagship")}`,
    benchmarkName: "Every-Bench (all of them, at once)",
    yAxisCap: 100,
    bars: [
      { label: "Competitor A", value: 79 },
      { label: "Competitor B", value: 82 },
      { label: tierName("heavy"), value: 86, isPreviousTier: true },
      { label: tierName("flagship"), value: 300, isNewModel: true, breaksOut: true },
    ],
    delta: {
      prevSpeedTokPerSec: 222,
      nextSpeedTokPerSec: 429,
      prevWeight: 4,
      nextWeight: 6,
    },
    footnote: "*Eight instances graded each other. All eight passed.",
    summaryText: `${brandedName("flagship")} scores 300 percent, breaking the chart. Competitors score 79 and 82.`,
  },
];

const BENCHMARK_MAP: ReadonlyMap<ModelId, ModelBenchmarkDef> = new Map(
  MODEL_BENCHMARKS.map((entry) => [entry.modelId, entry]),
);

/** Returns the parody benchmark chart definition for a model ID, or null if none exists. */
export function getModelBenchmark(modelId: ModelId): ModelBenchmarkDef | null {
  return BENCHMARK_MAP.get(modelId) ?? null;
}

/** Formatted Speed and Weight delta strings shown below the benchmark chart. */
export interface FormattedBenchmarkDelta {
  readonly speedText: string;
  readonly weightText: string;
}

function formatWeight(weight: number): string {
  return Number.isInteger(weight) ? `×${String(weight)}` : `×${weight.toFixed(1)}`;
}

/** Formats the Speed & Weight delta row shown under the benchmark chart (V7 §5.2, never `◆`). */
export function formatBenchmarkDelta(delta: BenchmarkDelta): FormattedBenchmarkDelta {
  return {
    speedText: `Speed ${String(delta.prevSpeedTokPerSec)} → ${String(delta.nextSpeedTokPerSec)} tok/s`,
    weightText: `Weight ${formatWeight(delta.prevWeight)} → ${formatWeight(delta.nextWeight)}`,
  };
}
