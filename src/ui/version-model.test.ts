import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { createInitialState } from "../core/state";
import { productVersion, shippedInAct, versionLabel } from "./version-model";

describe("version-model: Act · company vN.M header identity", () => {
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
});
