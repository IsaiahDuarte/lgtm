import { describe, expect, it } from "vitest";
import {
  autoReturnAnnouncement,
  backKeyModel,
  BAR_TABS,
  formatBadgeCount,
  isSideTab,
  navShortcut,
  parseTakeoverKind,
  shouldAutoReturn,
  SIDE_TABS,
  sideTabLabel,
  tabAriaLabel,
} from "./nav-model";
import type { BackTakeoverKind } from "./nav-model";

describe("nav-model", () => {
  it("exposes three rail tabs and two phone bar tabs", () => {
    expect(SIDE_TABS.map((t) => t.id)).toEqual(["upgrades", "squawk", "career"]);
    expect(BAR_TABS.map((t) => t.id)).toEqual(["upgrades", "squawk"]);
    expect(sideTabLabel("career")).toBe("Career");
    expect(isSideTab("career")).toBe(true);
    expect(isSideTab("code")).toBe(false);
  });

  it("maps global shortcut keys", () => {
    expect(navShortcut("1")).toBe("code");
    expect(navShortcut("2")).toBe("upgrades");
    expect(navShortcut("3")).toBe("squawk");
    expect(navShortcut("4")).toBe("career");
    expect(navShortcut("?")).toBe("help");
    expect(navShortcut(",")).toBe("settings");
    expect(navShortcut("5")).toBeNull();
    expect(navShortcut("a")).toBeNull();
  });

  it("returns back-key visuals for default and every takeover kind", () => {
    expect(backKeyModel(null)).toEqual({
      label: "Code",
      sub: "Back to coding",
      iconId: "back",
      band: null,
    });

    const cases: readonly {
      kind: BackTakeoverKind;
      band: string | null;
      iconId: string;
      sub: string;
    }[] = [
      { kind: "incident", band: "incident", iconId: "incident-siren", sub: "Back to incident" },
      { kind: "result", band: "incident", iconId: "incident-siren", sub: "Back to incident" },
      { kind: "boss", band: "boss", iconId: "boss-shield", sub: "Back to boss fight" },
      { kind: "audit", band: "boss", iconId: "boss-audit", sub: "Back to audit" },
      {
        kind: "conflict",
        band: "conflict",
        iconId: "merge-conflict",
        sub: "Back to merge conflict",
      },
      { kind: "rewrite", band: "boss", iconId: "rewrite", sub: "Back to rewrite" },
      { kind: "jobhop", band: null, iconId: "job-hop-offer", sub: "Back to offer" },
      { kind: "finale", band: "finale", iconId: "finale-rocket", sub: "Back to finale" },
    ];
    for (const entry of cases) {
      const model = backKeyModel(entry.kind);
      expect(model.band).toBe(entry.band);
      expect(model.iconId).toBe(entry.iconId);
      expect(model.sub).toBe(entry.sub);
      expect(autoReturnAnnouncement(entry.kind)).toContain("back to code");
      expect(parseTakeoverKind(entry.kind)).toBe(entry.kind);
    }
    expect(parseTakeoverKind(undefined)).toBeNull();
    expect(parseTakeoverKind("unknown")).toBeNull();
  });

  it("auto-returns only on null->kind transition on phone when away from code", () => {
    expect(shouldAutoReturn(null, "incident", false, "squawk")).toBe(true);
    expect(shouldAutoReturn(null, "boss", false, "career")).toBe(true);
    expect(shouldAutoReturn(null, "rewrite", false, "upgrades")).toBe(true);
    expect(shouldAutoReturn(null, "incident", false, "code")).toBe(false);
    expect(shouldAutoReturn(null, "incident", true, "squawk")).toBe(false);
    expect(shouldAutoReturn("incident", "incident", false, "upgrades")).toBe(false);
    expect(shouldAutoReturn("incident", null, false, "upgrades")).toBe(false);
    expect(shouldAutoReturn("boss", "incident", false, "upgrades")).toBe(false);
  });

  it("formats badge counts and builds accessible tab labels", () => {
    expect(formatBadgeCount(0)).toBe("0");
    expect(formatBadgeCount(1)).toBe("1");
    expect(formatBadgeCount(99)).toBe("99");
    expect(formatBadgeCount(100)).toBe("99+");

    expect(tabAriaLabel("upgrades", { kind: "none", count: 0 })).toBe("Upgrades");
    expect(tabAriaLabel("upgrades", { kind: "count", count: 3 })).toBe("Upgrades, 3 affordable");
    expect(tabAriaLabel("upgrades", { kind: "count", count: 140 })).toBe(
      "Upgrades, 140 affordable",
    );
    expect(tabAriaLabel("squawk", { kind: "accent", count: 1 })).toBe("Squawk, 1 needs a decision");
    expect(tabAriaLabel("squawk", { kind: "accent", count: 2 })).toBe("Squawk, 2 need a decision");
    expect(tabAriaLabel("squawk", { kind: "dot", count: 0 })).toBe("Squawk, new");
    expect(tabAriaLabel("career", { kind: "dot", count: 0 })).toBe("Career, new");
  });
});
