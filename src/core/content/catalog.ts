import { invariant } from "../assert";
import type { ActNumber, TicketId } from "../domain-types";
import { seconds } from "../units";
import { ACT23_UPGRADE_COPY } from "./act23/copy-act23";
import { ACT23_SQUAWK_LINES } from "./act23/dialogue-act23";
import { ACT2_HUNK_TEMPLATES } from "./act23/hunks-act2";
import { ACT3_HUNK_TEMPLATES } from "./act23/hunks-act3";
import { ACT23_MODELS, ACT23_MODEL_CAPABILITIES } from "./act23/models-act23";
import type {
  Act23ModelCapabilityDef,
  Act23SquawkLineDef,
  Act23SquawkTrigger,
  Act23UpgradeDef,
  Act23UpgradeEffectKind,
} from "./act23/schemas-act23";
import { ACT2_TICKETS } from "./act23/tickets-act2";
import { ACT3_TICKETS } from "./act23/tickets-act3";
import { ACT23_UPGRADES } from "./act23/upgrades-act23";
import { ACT1_UPGRADE_COPY } from "./copy";
import { ACT1_SQUAWK_LINES } from "./dialogue";
import { ACT1_HUNK_TEMPLATES } from "./hunks";
import { ACT1_MODELS } from "./models";
import { resolveModelId } from "./model-tiers";
import type {
  HunkTemplateDef,
  ModelDef,
  SquawkLineDef,
  TicketDef,
  UpgradeCopyDef,
  UpgradeDef,
} from "./schemas";
import { ACT1_TICKETS } from "./tickets";
import { ACT1_UPGRADES } from "./upgrades";

/** Unified V1 upgrade definition spanning Act 1 and Acts 2-3. */
export type V1UpgradeDef = UpgradeDef | Act23UpgradeDef;

/** Unified V1 upgrade effect kind union spanning all 3 acts. */
export type V1UpgradeEffectKind = Act23UpgradeEffectKind;

/** Unified V1 Squawk trigger union spanning all 3 acts. */
export type V1SquawkTrigger = Act23SquawkTrigger;

/** Unified V1 Squawk dialogue line spanning Act 1 and Acts 2-3. */
export type V1SquawkLineDef = SquawkLineDef | Act23SquawkLineDef;

const RUNTIME_ID_SEPARATOR = "#";

const DEFAULT_MODEL_CAPABILITIES: Act23ModelCapabilityDef = {
  autoPrompts: false,
  baseSwarmLanes: 1,
  maxSwarmLanes: 1,
  showsThinkingBubble: false,
  overthinkStallSec: seconds(0),
};

/** All 5 V7 Teraflop model tiers from Tab-complete through Megacluster. */
export const ALL_MODELS: readonly ModelDef[] = [...ACT1_MODELS, ...ACT23_MODELS];

/** All 59 V1+V9 upgrades (30 Act 1 + 29 Acts 2-3). */
export const ALL_UPGRADES: readonly V1UpgradeDef[] = [...ACT1_UPGRADES, ...ACT23_UPGRADES];

/** Unified upgrade copy lookup covering all 59 upgrades. */
export const ALL_UPGRADE_COPY: Readonly<Record<string, UpgradeCopyDef | undefined>> = {
  ...ACT1_UPGRADE_COPY,
  ...ACT23_UPGRADE_COPY,
};

/** All 88 tickets (24 Act 1 + 24 Act 2 + 40 Act 3/Endless). */
export const ALL_TICKETS: readonly TicketDef[] = [
  ...ACT1_TICKETS,
  ...ACT2_TICKETS,
  ...ACT3_TICKETS,
];

/** All 152 V1 TypeScript hunk templates (40 Act 1 + 56 Act 2 + 56 Act 3). */
export const ALL_HUNK_TEMPLATES: readonly HunkTemplateDef[] = [
  ...ACT1_HUNK_TEMPLATES,
  ...ACT2_HUNK_TEMPLATES,
  ...ACT3_HUNK_TEMPLATES,
];

/** All 208 V1 Squawk dialogue lines (76 Act 1 + 132 Acts 2-3). */
export const ALL_SQUAWK_LINES: readonly V1SquawkLineDef[] = [
  ...ACT1_SQUAWK_LINES,
  ...ACT23_SQUAWK_LINES,
];

const MODEL_MAP: ReadonlyMap<string, ModelDef> = new Map(ALL_MODELS.map((m) => [m.id, m]));
const MODEL_CAPABILITY_MAP: ReadonlyMap<string, Act23ModelCapabilityDef> = new Map(
  Object.entries(ACT23_MODEL_CAPABILITIES),
);
const UPGRADE_MAP: ReadonlyMap<string, V1UpgradeDef> = new Map(ALL_UPGRADES.map((u) => [u.id, u]));
const TICKET_MAP: ReadonlyMap<string, TicketDef> = new Map(ALL_TICKETS.map((t) => [t.id, t]));
const SQUAWK_MAP: ReadonlyMap<string, V1SquawkLineDef> = new Map(
  ALL_SQUAWK_LINES.map((line) => [line.id, line]),
);

const TICKETS_BY_ACT: Readonly<Record<ActNumber, readonly TicketDef[]>> = {
  1: ACT1_TICKETS,
  2: ACT2_TICKETS,
  3: ACT3_TICKETS,
};

const STORY_TICKETS_BY_ACT: Readonly<Record<ActNumber, readonly TicketDef[]>> = {
  1: ACT1_TICKETS.filter((t) => !t.isFiller),
  2: ACT2_TICKETS.filter((t) => !t.isFiller),
  3: ACT3_TICKETS.filter((t) => !t.isFiller),
};

const HUNKS_BY_ACT: Readonly<Record<ActNumber, readonly HunkTemplateDef[]>> = {
  1: ACT1_HUNK_TEMPLATES,
  2: ACT2_HUNK_TEMPLATES,
  3: ACT3_HUNK_TEMPLATES,
};

/** Returns the ModelDef for any model ID (resolving legacy aliases), or undefined if unknown. */
export function getModelDef(id: string): ModelDef | undefined {
  return MODEL_MAP.get(resolveModelId(id));
}

/** Returns runtime capability flags for any model ID (resolving legacy aliases). */
export function getModelCapabilities(id: string): Act23ModelCapabilityDef {
  return MODEL_CAPABILITY_MAP.get(resolveModelId(id)) ?? DEFAULT_MODEL_CAPABILITIES;
}

/** Returns the UpgradeDef for any V1 upgrade ID, or undefined if unknown. */
export function getUpgradeDef(id: string): V1UpgradeDef | undefined {
  return UPGRADE_MAP.get(id);
}

/** Returns the UpgradeCopyDef for any V1 upgrade ID, or undefined if unknown. */
export function getUpgradeCopy(id: string): UpgradeCopyDef | undefined {
  return ALL_UPGRADE_COPY[id];
}

/** Returns all tickets (story, filler, and bug templates) for the given act. */
export function getTicketsForAct(act: ActNumber): readonly TicketDef[] {
  return TICKETS_BY_ACT[act];
}

/** Returns ordered non-filler story tickets for the given act. */
export function getStoryTicketsForAct(act: ActNumber): readonly TicketDef[] {
  return STORY_TICKETS_BY_ACT[act];
}

/** Returns all TypeScript hunk templates authored for the given act. */
export function getHunkTemplatesForAct(act: ActNumber): readonly HunkTemplateDef[] {
  return HUNKS_BY_ACT[act];
}

/** Resolves any authored or runtime `<templateId>#<seq>` ticket ID across Acts 1-3. */
export function getTicketDef(id: TicketId): TicketDef {
  const exact = TICKET_MAP.get(id);
  if (exact !== undefined) return exact;
  const sepIndex = id.indexOf(RUNTIME_ID_SEPARATOR);
  if (sepIndex > 0) {
    const base = TICKET_MAP.get(id.slice(0, sepIndex));
    if (base !== undefined) return { ...base, id };
  }
  invariant(false, `Unknown ticket ID: ${id}`);
}

/** Returns any V1 Squawk dialogue line definition by ID, or undefined if unknown. */
export function getSquawkLineDef(id: string): V1SquawkLineDef | undefined {
  return SQUAWK_MAP.get(id);
}
