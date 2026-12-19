import { describe, expect, it } from "vitest";
import { ACT1_UPGRADE_COPY } from "../core/content/copy";
import { getAct1Upgrade } from "../core/content/upgrades";
import {
  formatBadge,
  formatCountdown,
  formatDayClock,
  formatDollars,
  formatEffectAmount,
  formatNumber,
  formatRatePerMin,
  formatSquawkText,
  formatUpgradeEffectText,
  interpolate,
  tokenizeTsLine,
} from "./format";

describe("formatNumber", () => {
  it("prints integers below 1,000 without decimals", () => {
    expect(formatNumber(0)).toBe("0");
    expect(formatNumber(7.9)).toBe("7");
    expect(formatNumber(612)).toBe("612");
    expect(formatNumber(999.99)).toBe("999");
  });

  it("uses 3 significant figures across the full K..Dc suffix ladder", () => {
    expect(formatNumber(1000)).toBe("1.00K");
    expect(formatNumber(1240)).toBe("1.24K");
    expect(formatNumber(41_200)).toBe("41.2K");
    expect(formatNumber(120_000)).toBe("120K");
    expect(formatNumber(2_310_000)).toBe("2.31M");
    expect(formatNumber(9_800_000_000)).toBe("9.80B");
    expect(formatNumber(4.56e12)).toBe("4.56T");
    expect(formatNumber(1e15)).toBe("1.00Qa");
    expect(formatNumber(6.4575e16)).toBe("64.6Qa");
    expect(formatNumber(1e18)).toBe("1.00Qi");
    expect(formatNumber(1.234e21)).toBe("1.23Sx");
    expect(formatNumber(9.99e23)).toBe("999Sx");
    expect(formatNumber(1e24)).toBe("1.00Sp");
    expect(formatNumber(1e27)).toBe("1.00Oc");
    expect(formatNumber(1e30)).toBe("1.00No");
    expect(formatNumber(1e33)).toBe("1.00Dc");
  });

  it("carries rounding into the next tier instead of printing 1000K", () => {
    expect(formatNumber(999_950)).toBe("1.00M");
    expect(formatNumber(999_999_999)).toBe("1.00B");
    expect(formatNumber(9.9995e14)).toBe("1.00Qa");
    expect(formatNumber(9.9995e35)).toBe("1.00e36");
  });

  it("switches to mantissa + exponent at 1e36", () => {
    expect(formatNumber(1e36)).toBe("1.00e36");
    expect(formatNumber(1.234e42)).toBe("1.23e42");
  });

  it("keeps the sign and survives non-finite input", () => {
    expect(formatNumber(-41_200)).toBe("-41.2K");
    expect(formatNumber(-3)).toBe("-3");
    expect(formatNumber(Number.NaN)).toBe("0");
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe("0");
  });
});

describe("currency and rate labels", () => {
  it("prefixes the dollar glyph after the sign", () => {
    expect(formatDollars(41_200)).toBe("$41.2K");
    expect(formatDollars(-12)).toBe("-$12");
    expect(formatDollars(9.99e23)).toBe("$999Sx");
    expect(formatDollars(1.23e21)).toBe("$1.23Sx");
    expect(formatDollars(1e36)).toBe("$1.00e36");
  });

  it("converts per-second income into a signed per-minute rate", () => {
    expect(formatRatePerMin(21.7)).toBe("+$1.30K/min");
    expect(formatRatePerMin(0)).toBe("+$0/min");
    expect(formatRatePerMin(-1)).toBe("-$60/min");
    expect(formatRatePerMin(2, "")).toBe("+120/min");
  });
});

describe("formatBadge", () => {
  it("hides zero, prints counts and caps at 99+", () => {
    expect(formatBadge(0)).toBe("");
    expect(formatBadge(-4)).toBe("");
    expect(formatBadge(12)).toBe("12");
    expect(formatBadge(99)).toBe("99");
    expect(formatBadge(100)).toBe("99+");
    expect(formatBadge(12_345)).toBe("99+");
  });
});

describe("formatDayClock", () => {
  it("starts the day at 9:00am and spans 24 hours in 360 seconds", () => {
    expect(formatDayClock(0)).toBe("9:00am");
    expect(formatDayClock(45)).toBe("12:00pm");
    expect(formatDayClock(90)).toBe("3:00pm");
    expect(formatDayClock(225)).toBe("12:00am");
    expect(formatDayClock(270)).toBe("3:00am");
  });

  it("wraps values outside a single day", () => {
    expect(formatDayClock(360)).toBe("9:00am");
    expect(formatDayClock(-15)).toBe("8:00am");
  });
});

describe("formatCountdown", () => {
  it("rounds up to whole seconds with m:ss and h:mm:ss", () => {
    expect(formatCountdown(37.2)).toBe("0:38");
    expect(formatCountdown(62)).toBe("1:02");
    expect(formatCountdown(3605)).toBe("1:00:05");
  });

  it("clamps negatives and non-finite input to 0:00", () => {
    expect(formatCountdown(-3)).toBe("0:00");
    expect(formatCountdown(Number.NaN)).toBe("0:00");
  });
});

describe("Squawk text", () => {
  const line = {
    maskedText: "{{who}} shipped it, f***",
    uncensoredText: "{{who}} shipped it, fuck",
  };

  it("interpolates vars and formats numbers", () => {
    expect(interpolate("+{{users}} users for {{name}}", { users: 1240, name: "Dana" })).toBe(
      "+1.24K users for Dana",
    );
  });

  it("keeps unknown placeholders visible so content bugs are easy to spot", () => {
    expect(interpolate("hi {{missing}}", {})).toBe("hi {{missing}}");
    expect(interpolate("hi {{missing}}", undefined)).toBe("hi {{missing}}");
  });

  it("masks by default and uses uncensoredText only when uncensored is on", () => {
    expect(formatSquawkText(line, { who: "Theo" }, false)).toBe("Theo shipped it, f***");
    expect(formatSquawkText(line, { who: "Theo" }, true)).toBe("Theo shipped it, fuck");
  });

  it("falls back to the masked text when no uncensored twin exists", () => {
    expect(formatSquawkText({ maskedText: "all clean" }, undefined, true)).toBe("all clean");
  });
});

describe("upgrade effect text", () => {
  it("multiplies fractional percentage effects by 100", () => {
    expect(formatEffectAmount({ effectKind: "stream_speed_pct", effectPerLevel: 0.2 })).toBe("20");
    expect(formatEffectAmount({ effectKind: "token_cost_reduction", effectPerLevel: 0.12 })).toBe(
      "12",
    );
  });

  it("prints counts as plain numbers", () => {
    expect(formatEffectAmount({ effectKind: "server_capacity", effectPerLevel: 250 })).toBe("250");
    expect(formatEffectAmount({ effectKind: "flow_duration_sec", effectPerLevel: 3 })).toBe("3");
  });

  it("fills {{effect}} from real Act 1 content", () => {
    const fastStream = getAct1Upgrade("fast_stream");
    const plusPlan = getAct1Upgrade("plus_plan");
    expect(fastStream && formatUpgradeEffectText(fastStream, ACT1_UPGRADE_COPY.fast_stream)).toBe(
      "+20% stream speed",
    );
    expect(plusPlan && formatUpgradeEffectText(plusPlan, ACT1_UPGRADE_COPY.plus_plan)).toBe(
      "+10 token cap",
    );
  });

  it("leaves copy without a placeholder untouched", () => {
    expect(
      formatUpgradeEffectText(
        { effectKind: "auto_commit", effectPerLevel: 1 },
        ACT1_UPGRADE_COPY.auto_commit,
      ),
    ).toBe("Commits land automatically");
  });
});

describe("tokenizeTsLine", () => {
  const kinds = (text: string) => tokenizeTsLine(text).map((token) => [token.kind, token.text]);
  const join = (text: string) =>
    tokenizeTsLine(text)
      .map((token) => token.text)
      .join("");

  it("round-trips every line exactly", () => {
    const samples = [
      "export async function approveClaim(id: string) {",
      '  const apiKey = "sk_live_123"; // TODO: rotate',
      "  for (let i = 0; i <= items.length; i++) {",
      "  return <ClaimBadge status={claim.status} />;",
      "  const n = 0x1f + 1_000 + 2.5e3 + 10n; /* odd */ x",
      '  `tpl ${value}` + \'single\' + "esc \\" quote"',
      "",
    ];
    for (const sample of samples) expect(join(sample)).toBe(sample);
  });

  it("classifies keywords, functions, types and punctuation", () => {
    expect(kinds("export function approveClaim(id: string) {")).toEqual([
      ["keyword", "export"],
      ["text", " "],
      ["keyword", "function"],
      ["text", " "],
      ["function", "approveClaim"],
      ["punct", "("],
      ["text", "id"],
      ["punct", ":"],
      ["text", " "],
      ["type", "string"],
      ["punct", ")"],
      ["text", " "],
      ["punct", "{"],
    ]);
  });

  it("marks member access and object keys as properties", () => {
    const tokens = kinds("db.claim.findUnique({ where: { id } })");
    expect(tokens).toContainEqual(["property", "claim"]);
    expect(tokens).toContainEqual(["function", "findUnique"]);
    expect(tokens).toContainEqual(["property", "where"]);
    expect(tokens).toContainEqual(["text", "id"]);
  });

  it("recognises strings, numbers, comments, constants and PascalCase types", () => {
    const tokens = kinds('if (claim.amount > LIMIT) return null; // 🐛 "x" Claim');
    expect(tokens).toContainEqual(["number", "LIMIT"]);
    expect(tokens).toContainEqual(["number", "null"]);
    expect(tokens).toContainEqual(["comment", '// 🐛 "x" Claim']);
    expect(kinds('const s: Claim = "a"')).toContainEqual(["type", "Claim"]);
    expect(kinds('const s: Claim = "a"')).toContainEqual(["string", '"a"']);
    expect(kinds("x = 42")).toContainEqual(["number", "42"]);
  });

  it("closes unterminated strings and block comments at the end of the line", () => {
    expect(kinds('"open')).toEqual([["string", '"open']]);
    expect(kinds("/* open")).toEqual([["comment", "/* open"]]);
  });
});
