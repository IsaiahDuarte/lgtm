import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkCssFiles,
  countCssLines,
  findRawColourLiterals,
  MAX_CSS_LINES,
  stripCssComments,
} from "./check-css";

function withTempRoot(files: Readonly<Record<string, string>>, run: (root: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "lgtm-css-check-"));
  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    for (const [relPath, content] of Object.entries(files)) {
      const fullPath = join(dir, relPath);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, content, "utf8");
    }
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function makeLines(count: number, lineText = ".x { color: var(--fg); }"): string {
  return `${Array.from({ length: count }, () => lineText).join("\n")}\n`;
}

describe("check-css line limits", () => {
  it("passes files at or below the 300-line limit and counts lines accurately", () => {
    expect(countCssLines("")).toBe(0);
    expect(countCssLines("a {}\n")).toBe(1);
    expect(countCssLines("a {}\r\nb {}\r\n")).toBe(2);

    withTempRoot(
      {
        "src/ui/small.css": makeLines(12),
        "src/ui/exact.css": makeLines(MAX_CSS_LINES),
      },
      (root) => {
        const result = checkCssFiles(root, { maxLinesAllowlist: {}, rawColourAllowlist: {} });
        expect(result.scannedFiles).toEqual(["src/ui/exact.css", "src/ui/small.css"]);
        expect(result.violations).toEqual([]);
      },
    );
  });

  it("fails non-allowlisted files exceeding 300 lines", () => {
    withTempRoot({ "src/ui/styles/bloated.css": makeLines(MAX_CSS_LINES + 1) }, (root) => {
      const result = checkCssFiles(root, { maxLinesAllowlist: {}, rawColourAllowlist: {} });
      expect(result.violations).toHaveLength(1);
      expect(result.violations[0]?.rule).toBe("max-lines");
      expect(result.violations[0]?.file).toBe("src/ui/styles/bloated.css");
      expect(result.violations[0]?.message).toContain("301 lines exceeds 300-line limit");
    });
  });

  it("enforces frozen allowlist ceilings, rejects growth, and ignores deleted allowlist entries", () => {
    const allowlist = {
      "src/ui/styles/legacy.css": 350,
      "src/ui/styles/deleted-career.css": 902,
    };

    withTempRoot({ "src/ui/styles/legacy.css": makeLines(350) }, (root) => {
      const passResult = checkCssFiles(root, {
        maxLinesAllowlist: allowlist,
        rawColourAllowlist: {},
      });
      expect(passResult.violations).toEqual([]);
    });

    withTempRoot({ "src/ui/styles/legacy.css": makeLines(351) }, (root) => {
      const failResult = checkCssFiles(root, {
        maxLinesAllowlist: allowlist,
        rawColourAllowlist: {},
      });
      expect(failResult.violations).toHaveLength(1);
      expect(failResult.violations[0]?.rule).toBe("max-lines");
      expect(failResult.violations[0]?.message).toContain("351 lines exceeds frozen allowlist cap");
    });
  });
});

describe("check-css raw colour guardrails", () => {
  it("fails on raw #hex, rgb(), rgba(), hsl(), hsla(), and oklch() literals", () => {
    const css = [
      ".a { color: #fff; }",
      ".b { color: #123456; }",
      ".c { color: #11223344; }",
      ".d { background: rgb(10, 20, 30); }",
      ".e { background: rgba(10, 20, 30, 0.5); }",
      ".f { border-color: hsl(120, 50%, 40%); }",
      ".g { border-color: hsla(120 50% 40% / 0.8); }",
      ".h { outline-color: oklch(0.65 0.14 250); }",
      ".i { color: RGB(0 0 0 / 0.5); }",
    ].join("\n");

    withTempRoot({ "src/ui/styles/raw.css": css }, (root) => {
      const result = checkCssFiles(root, { maxLinesAllowlist: {}, rawColourAllowlist: {} });
      expect(result.violations.map((item) => item.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(result.violations.every((item) => item.rule === "no-raw-colour")).toBe(true);
    });
  });

  it("ignores raw colour examples inside single-line and multi-line comments while preserving line numbers", () => {
    const css = [
      "/* token example: #ff00aa and rgb(255, 0, 0) */",
      ".ok {",
      "  /* multi-line comment",
      "     rgba(0, 0, 0, 0.5)",
      "     hsl(10 20% 30%) oklch(0.5 0.1 100)",
      "  */",
      "  color: var(--fg);",
      "  background: color-mix(in srgb, var(--accent) 20%, transparent);",
      "}",
      ".bad { /* #aaa */ border-color: #f00; }",
    ].join("\n");

    expect(stripCssComments("/* #123\n#456 */\n.a {}").split("\n")).toHaveLength(3);
    const matches = findRawColourLiterals(css);
    expect(matches).toEqual([{ line: 10, literal: "#f00" }]);
  });

  it("exempts src/ui/tokens.css from raw colour rules while enforcing raw colour allowlist caps", () => {
    const tokensCss = [
      ":root {",
      "  --bg: #0b0e14;",
      "  --tint: rgba(255, 255, 255, 0.1);",
      "  --hsl: hsl(210 40% 50%);",
      "  --oklch: oklch(0.7 0.12 180);",
      "}",
    ].join("\n");
    const maskedCss = [
      ".mask {",
      "  -webkit-mask: linear-gradient(90deg, #000 50%, rgb(0 0 0 / 0.2) 0);",
      "}",
    ].join("\n");

    withTempRoot(
      { "src/ui/tokens.css": tokensCss, "src/ui/styles/dock.css": maskedCss },
      (root) => {
        const passResult = checkCssFiles(root, {
          maxLinesAllowlist: {},
          rawColourAllowlist: { "src/ui/styles/dock.css": 2 },
        });
        expect(passResult.violations).toEqual([]);

        const failResult = checkCssFiles(root, {
          maxLinesAllowlist: {},
          rawColourAllowlist: { "src/ui/styles/dock.css": 1 },
        });
        expect(failResult.violations).toHaveLength(1);
        expect(failResult.violations[0]?.rule).toBe("no-raw-colour");
        expect(failResult.violations[0]?.message).toContain("exceeds frozen allowlist cap of 1");
      },
    );
  });

  it("passes against the live repository src/**/*.css tree", () => {
    const repoRoot = resolve(import.meta.dirname, "..");
    const result = checkCssFiles(repoRoot);
    expect(result.scannedFiles.length).toBeGreaterThan(0);
    expect(result.violations).toEqual([]);
  });
});
