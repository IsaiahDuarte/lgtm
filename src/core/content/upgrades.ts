import type { UpgradeDef } from "./schemas";
import { ACT1_PRACTICE_UPGRADES } from "./upgrades-practices";
import type { Act1PracticeId } from "./upgrades-practices";
import { ACT1_SKILL_UPGRADES } from "./upgrades-skills";
import { ACT1_TOOL_UPGRADES } from "./upgrades-tools";

/** Complete Act 1 upgrade catalog combining Tools ($), Skills (XP), and Practices (Lessons). */
export const ACT1_UPGRADES = [
  ...ACT1_TOOL_UPGRADES,
  ...ACT1_SKILL_UPGRADES,
  ...ACT1_PRACTICE_UPGRADES,
] as const satisfies readonly UpgradeDef[];

/** Derived literal union of all Act 1 upgrade identifiers. */
export type Act1UpgradeId = (typeof ACT1_UPGRADES)[number]["id"];

export type { Act1PracticeId };

const ACT1_UPGRADE_MAP: ReadonlyMap<string, UpgradeDef> = new Map(
  ACT1_UPGRADES.map((upgrade) => [upgrade.id, upgrade]),
);

/** Returns the Act 1 UpgradeDef for a given upgrade ID, or undefined if unknown. */
export function getAct1Upgrade(upgradeId: string): UpgradeDef | undefined {
  return ACT1_UPGRADE_MAP.get(upgradeId);
}
