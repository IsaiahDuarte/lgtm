/**
 * Pure presentation helpers for V9 Seat Assignment Sheet (`v9-seats-sheet.ts`):
 * role icons, short labels, tier behavior quirks, and seat sheet titles.
 */
import type { ModelTierRole } from "../core/content/schemas";
import { AGENT_ROLES, getTierRoleProfile } from "../core/content/v9/agent-roles";
import type { AgentRoleId } from "../core/content/v9/index";
import type { AgentOrgView } from "../core/selectors/v9-selectors";
import type { SpriteIconId } from "./icon-ids";

export const ALL_SEAT_ROLES: readonly AgentRoleId[] = [
  "coder",
  "reviewer",
  "fixer",
  "planner",
  "release",
];

export const ERA2_SEAT_ROLES: readonly AgentRoleId[] = ["coder", "reviewer"];

export const SEAT_ROLE_ICONS: Readonly<Record<AgentRoleId, SpriteIconId>> = {
  coder: "terminal",
  reviewer: "eye",
  fixer: "wrench",
  planner: "layers",
  release: "rocket",
};

export const SEAT_ROLE_SHORT_LABELS: Readonly<Record<AgentRoleId, string>> = {
  coder: "Code",
  reviewer: "Rev",
  fixer: "Fix",
  planner: "Plan",
  release: "Rel",
};

const REVIEWER_QUIRK: Readonly<Record<ModelTierRole, string>> = {
  starter: "cheap, misses subtle bugs",
  fast: "sycophant LGTM on misses",
  workhorse: "balanced catch & token cost",
  heavy: "deep trace, heavy token burn",
  flagship: "quorum votes, splits escalate",
};

/** Returns a concise single-line behavior quirk for a Teraflop tier in the selected role. */
export function seatTierQuirkText(
  role: AgentRoleId,
  tier: ModelTierRole,
  org: Pick<AgentOrgView, "reviewerCatchRatesPct">,
): string {
  const p = getTierRoleProfile(tier);
  if (role === "reviewer") {
    return `${String(org.reviewerCatchRatesPct[tier])}% catch · ${REVIEWER_QUIRK[tier]}`;
  }
  if (role === "coder") {
    const speed = Math.round(p.coderSpeedMult * 100);
    const bugs = Math.round(p.coderBugMult * 100);
    return `${String(speed)}% speed · ${String(bugs)}% bug rate`;
  }
  if (role === "fixer") {
    const clean = Math.round((1 - p.fixerHotfixNewBugChance) * 100);
    const scope = p.fixerCanHandleCritical ? "Handles critical" : "Routine incidents";
    return `${scope} · ${String(clean)}% clean fix`;
  }
  if (role === "planner") {
    const lanes = p.plannerFanOutLanes;
    return `Fans out ${String(lanes)} parallel ${lanes === 1 ? "lane" : "lanes"}`;
  }
  const speed = Math.round(p.releaseSpeedMult * 100);
  const safe = Math.round(p.releaseSafeRollbackChance * 100);
  return `${String(speed)}% ship speed · ${String(safe)}% safe rollback`;
}

/** Formats the dialog heading (`Lane N seat` in Era 3, or `<Role> seat` in Era 2). */
export function formatSeatSheetTitle(seatId: string, org: AgentOrgView): string {
  const idx = org.seats.findIndex((seat) => seat.seatId === seatId);
  const seat = idx >= 0 ? org.seats[idx] : undefined;
  if (!org.isEra3OrgMap && seat !== undefined) {
    return `${AGENT_ROLES[seat.role].name} seat`;
  }
  return `Lane ${String(idx >= 0 ? idx + 1 : 1)} seat`;
}

/** Formats the shared per-seat token budget share shown once in the Seat sheet header. */
export function formatSeatTokenShare(perSeatTokenShare: number): string {
  const sharePct = Math.max(1, Math.round(perSeatTokenShare * 100));
  return `${String(sharePct)}% of tokens per seat`;
}
