import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import { createInitialState } from "../core/state";
import { seconds, xp } from "../core/units";
import {
  careerProgress,
  formatTokenRefill,
  productVersion,
  shippedInAct,
  tokenTone,
  userCapacityTone,
  versionLabel,
} from "./version-model";

describe("version-model: header identity, career progress, and status tones", () => {
  it("counts only this act's shipped tickets, runtime ids included", () => {
    const [first, second] = getStoryTicketsForAct(1);
    const ids = [first?.id ?? "", `${second?.id ?? ""}#2`, "unknown-ticket"];
    expect(shippedInAct(ids, 1)).toBe(2);
    expect(shippedInAct(ids, 3)).toBe(0);
  });

  it("formats the product version per act", () => {
    expect(productVersion(1, 3)).toBe("v0.3");
    expect(productVersion(2, 0)).toBe("v2.0");
    expect(productVersion(3, -1)).toBe("v1.0");
  });

  it("labels the header for Act 1 and Act 3", () => {
    const act1 = versionLabel(createInitialState(1));
    expect(act1).toMatchObject({ act: "Act 1", company: "Bluefin", version: "v0.0" });
    expect(act1.ariaLabel).toBe("Act 1, Bluefin v0.0, 0 features shipped");
    const base = createInitialState(1);
    const ticket = getStoryTicketsForAct(1)[0]?.id ?? "";
    const shipped = { ...base, sprint: { ...base.sprint, shippedTicketIds: [ticket] } };
    expect(versionLabel(shipped).ariaLabel).toMatch(/1 feature shipped$/);
    const act3 = { ...base, clock: { ...base.clock, act: 3 as const } };
    expect(versionLabel(act3)).toMatchObject({ company: "Sprout", version: "v1.0" });
  });

  it("never drops Junior → Mid progress after XP is spent on Skills", () => {
    const base = createInitialState(1);
    const required = CORE_TUNING.economy.act1PromotionXpRequired;
    const act1Tickets = getStoryTicketsForAct(1).map((t) => t.id);
    const afterSkills = careerProgress({
      ...base,
      sprint: { ...base.sprint, shippedTicketIds: act1Tickets },
      currencies: { ...base.currencies, xp: xp(2) },
      stats: { ...base.stats, lifetimeXp: xp(required + 40) },
    });
    expect(afterSkills.ratio).toBe(1);
    expect(afterSkills.isReady).toBe(true);
    expect(afterSkills.shortLabel).toBe("Promo ready");
  });

  it("tracks career promotion progress across Acts 1, 2, and 3", () => {
    const base = createInitialState(1);
    const act1Zero = careerProgress(base);
    expect(act1Zero.ratio).toBe(0);
    expect(act1Zero.isReady).toBe(false);
    expect(act1Zero.shortLabel).toBe("→ Mid");

    const act1Tickets = getStoryTicketsForAct(1).map((t) => t.id);
    const act1Done = careerProgress({
      ...base,
      sprint: { ...base.sprint, shippedTicketIds: act1Tickets },
      currencies: { ...base.currencies, xp: CORE_TUNING.economy.act1PromotionXpRequired },
    });
    expect(act1Done.ratio).toBe(1);
    expect(act1Done.isReady).toBe(true);
    expect(act1Done.shortLabel).toBe("Promo ready");

    const act2Mid = careerProgress({
      ...base,
      clock: { ...base.clock, act: 2 as const, careerLevel: "mid" as const },
      sprint: {
        ...base.sprint,
        shippedTicketIds: getStoryTicketsForAct(2)
          .slice(0, 10)
          .map((t) => t.id),
      },
    });
    expect(act2Mid.ratio).toBeCloseTo(0.5, 2);
    expect(act2Mid.shortLabel).toBe("→ Senior");

    const act3Endless = careerProgress({
      ...base,
      clock: { ...base.clock, act: 3 as const, careerLevel: "senior" as const },
      currencies: { ...base.currencies, xp: xp(500) },
      ending: {
        chosenEndingId: "ending_review_true",
        unlockedEndingIds: ["ending_review_true"],
        reachedAtSec: seconds(6000),
        endlessUnlocked: true,
        endlessActive: true,
      },
    });
    expect(act3Endless.ratio).toBe(1);
    expect(act3Endless.shortLabel).toBe("Endless");
  });

  it("formats token refill rates and computes token & user capacity tones", () => {
    expect(formatTokenRefill(0.85)).toBe("+0.9/s");
    expect(formatTokenRefill(1)).toBe("+1.0/s");
    expect(formatTokenRefill(14.6)).toBe("+14/s");
    expect(formatTokenRefill(0)).toBe("+0/s");

    expect(tokenTone(1, 10, 2)).toBe("danger");
    expect(tokenTone(2, 10, 2)).toBe("low");
    expect(tokenTone(8, 10, 2)).toBe("ok");

    expect(userCapacityTone(100, 250)).toBe("ok");
    expect(userCapacityTone(175, 250)).toBe("warn");
    expect(userCapacityTone(260, 250)).toBe("over");
  });
});
