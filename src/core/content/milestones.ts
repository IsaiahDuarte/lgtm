import { dollars, users } from "../units";
import type { MilestoneDef } from "./schemas";

/** Early Act 1 pacing milestones paying starter $ rewards alongside toasts (spec-v1.md §8). */
export const ACT1_MILESTONES = [
  {
    id: "m_first_commit",
    act: 1,
    condition: { kind: "commits_landed", count: 1 },
    rewardDollars: dollars(10),
  },
  {
    id: "m_first_ship",
    act: 1,
    condition: { kind: "tickets_shipped", count: 1 },
    rewardDollars: dollars(10),
  },
  {
    id: "m_first_upgrade",
    act: 1,
    condition: { kind: "upgrades_bought", count: 1 },
    rewardDollars: dollars(6),
  },
  {
    id: "m_first_eagle_eye",
    act: 1,
    condition: { kind: "bugs_caught_review", count: 1 },
    rewardDollars: dollars(12),
  },
  {
    id: "m_ten_commits",
    act: 1,
    condition: { kind: "commits_landed", count: 10 },
    rewardDollars: dollars(14),
  },
  {
    id: "m_first_ci_catch",
    act: 1,
    condition: { kind: "bugs_caught_ci", count: 1 },
    rewardDollars: dollars(20),
  },
  {
    id: "m_quill_chat_unlocked",
    act: 1,
    condition: { kind: "model_unlocked", modelId: "quill-chat" },
    rewardDollars: dollars(55),
  },
  {
    id: "m_five_tickets",
    act: 1,
    condition: { kind: "tickets_shipped", count: 5 },
    rewardDollars: dollars(20),
  },
  {
    id: "m_first_flow",
    act: 1,
    condition: { kind: "flow_triggered", count: 1 },
    rewardDollars: dollars(14),
  },
  {
    id: "m_first_golden_prompt",
    act: 1,
    condition: { kind: "golden_prompt_tapped", count: 1 },
    rewardDollars: dollars(14),
  },
  {
    id: "m_hundred_users",
    act: 1,
    condition: { kind: "users_reached", count: users(100) },
    rewardDollars: dollars(35),
  },
  {
    id: "m_first_incident",
    act: 1,
    condition: { kind: "incidents_survived", count: 1 },
    rewardDollars: dollars(45),
  },
  {
    id: "m_ten_tickets",
    act: 1,
    condition: { kind: "tickets_shipped", count: 10 },
    rewardDollars: dollars(60),
  },
  {
    id: "m_five_hundred_users",
    act: 1,
    condition: { kind: "users_reached", count: users(500) },
    rewardDollars: dollars(90),
  },
  {
    id: "m_fifteen_tickets",
    act: 1,
    condition: { kind: "tickets_shipped", count: 15 },
    rewardDollars: dollars(120),
  },
  {
    id: "m_twenty_tickets",
    act: 1,
    condition: { kind: "tickets_shipped", count: 20 },
    rewardDollars: dollars(200),
  },
] as const satisfies readonly MilestoneDef[];

/** Derived literal union of all Act 1 milestone identifiers. */
export type Act1MilestoneId = (typeof ACT1_MILESTONES)[number]["id"];

const ACT1_MILESTONE_MAP: ReadonlyMap<string, MilestoneDef> = new Map(
  ACT1_MILESTONES.map((milestone) => [milestone.id, milestone]),
);

/** Returns the Act 1 MilestoneDef for a given milestone ID, or undefined if unknown. */
export function getAct1Milestone(milestoneId: string): MilestoneDef | undefined {
  return ACT1_MILESTONE_MAP.get(milestoneId);
}
