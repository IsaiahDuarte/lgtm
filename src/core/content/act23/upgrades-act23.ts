import type { Act23UpgradeDef } from "./schemas-act23";
import { ACT23_PRACTICE_UPGRADES } from "./upgrades-act23-practices";
import type { Act23PracticeId } from "./upgrades-act23-practices";
import { ACT23_SKILL_UPGRADES } from "./upgrades-act23-skills";
import type { Act23SkillId } from "./upgrades-act23-skills";
import { ACT23_TOOL_UPGRADES } from "./upgrades-act23-tools";
import type { Act23ToolId } from "./upgrades-act23-tools";

/** Complete Acts 2 and 3 upgrade catalog combining Tools ($), Skills (XP), and Practices (Lessons). */
export const ACT23_UPGRADES = [
  ...ACT23_TOOL_UPGRADES,
  ...ACT23_SKILL_UPGRADES,
  ...ACT23_PRACTICE_UPGRADES,
] as const satisfies readonly Act23UpgradeDef[];

/** Derived literal union of all Act 2-3 upgrade identifiers. */
export type Act23UpgradeId = (typeof ACT23_UPGRADES)[number]["id"];

export type { Act23PracticeId, Act23SkillId, Act23ToolId };

const ACT23_UPGRADE_MAP: ReadonlyMap<string, Act23UpgradeDef> = new Map(
  ACT23_UPGRADES.map((upgrade) => [upgrade.id, upgrade]),
);

/** Returns the Act 2-3 UpgradeDef for a given upgrade ID, or undefined if unknown. */
export function getAct23Upgrade(upgradeId: string): Act23UpgradeDef | undefined {
  return ACT23_UPGRADE_MAP.get(upgradeId);
}
