import { existsSync, mkdirSync, readdirSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { ESLint } from "eslint";
import { afterAll, describe, expect, it } from "vitest";

const LGTM_ROOT = resolve(import.meta.dirname, "..");
const VAULT_ROOT = resolve(LGTM_ROOT, "..");
const CONFIG_FILE = resolve(LGTM_ROOT, "eslint.config.js");

const TEMP_FILES: string[] = [];
const CREATED_DIRS: string[] = [];

function ensureDirTracked(dirPath: string): void {
  if (existsSync(dirPath)) return;
  ensureDirTracked(dirname(dirPath));
  mkdirSync(dirPath);
  CREATED_DIRS.push(dirPath);
}

function writeTempFile(relativePath: string, content: string): string {
  const fullPath = resolve(LGTM_ROOT, relativePath);
  ensureDirTracked(dirname(fullPath));
  writeFileSync(fullPath, content, "utf8");
  TEMP_FILES.push(fullPath);
  return fullPath;
}

function cleanupTempArtifacts(): void {
  for (const filePath of TEMP_FILES.splice(0)) {
    rmSync(filePath, { force: true });
  }
  for (const dirPath of CREATED_DIRS.splice(0).reverse()) {
    if (existsSync(dirPath) && readdirSync(dirPath).length === 0) {
      rmdirSync(dirPath);
    }
  }
}

function createLinter(cwd: string): ESLint {
  return new ESLint({
    cwd,
    overrideConfigFile: CONFIG_FILE,
  });
}

function ruleIdsFrom(results: readonly ESLint.LintResult[]): readonly string[] {
  return results.flatMap((result) => result.messages.map((message) => message.ruleId ?? "unknown"));
}

describe("ESLint architecture and safety rules", () => {
  const lgtmLinter = createLinter(LGTM_ROOT);
  const vaultLinter = createLinter(VAULT_ROOT);

  afterAll(() => {
    cleanupTempArtifacts();
  });

  it("fails lint on circular .ts imports via import-x/no-cycle", async () => {
    const fileA = writeTempFile(
      "tools/__eslint_cycle_fixture__/a.ts",
      'import { valueB } from "./b";\nexport const valueA = valueB + 1;\n',
    );
    writeTempFile(
      "tools/__eslint_cycle_fixture__/b.ts",
      'import { valueA } from "./a";\nexport const valueB = valueA + 1;\n',
    );

    const results = await lgtmLinter.lintFiles([fileA]);
    expect(ruleIdsFrom(results)).toContain("import-x/no-cycle");
  }, 15_000);

  it("fails lint when src/core imports src/platform regardless of process.cwd()", async () => {
    const code = 'import { APP_TARGET } from "../platform/target";\nexport const t = APP_TARGET;\n';
    const virtualCoreFile = resolve(LGTM_ROOT, "src/core/assert.ts");

    const fromLgtm = await lgtmLinter.lintText(code, { filePath: virtualCoreFile });
    expect(ruleIdsFrom(fromLgtm)).toContain("import-x/no-restricted-paths");

    const fromVault = await vaultLinter.lintText(code, { filePath: virtualCoreFile });
    expect(ruleIdsFrom(fromVault)).toContain("import-x/no-restricted-paths");
  }, 15_000);

  it("enforces render <-> ui isolation while allowing core types, selectors, and content", async () => {
    writeTempFile("src/ui/__eslint_fixture__/probe.ts", "export const uiLabel = 'ok';\n");
    writeTempFile(
      "src/core/selectors/__eslint_fixture__/probe.ts",
      "export function selectLabel(): string { return 'ok'; }\n",
    );
    writeTempFile(
      "src/core/content/__eslint_fixture__/probe.ts",
      "export const CONTENT_ITEM = 'ok';\n",
    );

    const renderImportsUi = writeTempFile(
      "src/render/__eslint_fixture__/probe-bad-ui.ts",
      'import { uiLabel } from "../../ui/__eslint_fixture__/probe";\nexport const rendered = uiLabel;\n',
    );
    const uiImportsStep = writeTempFile(
      "src/ui/__eslint_fixture__/probe-bad-step.ts",
      'import { step } from "../../core/step";\nexport const runner = step;\n',
    );
    const uiImportsAllowed = writeTempFile(
      "src/ui/__eslint_fixture__/probe-good.ts",
      [
        'import type { ActNumber } from "../../core/domain-types";',
        'import { selectLabel } from "../../core/selectors/__eslint_fixture__/probe";',
        'import { CONTENT_ITEM } from "../../core/content/__eslint_fixture__/probe";',
        "export const summary: `${string}:${string}:${ActNumber}` = `${selectLabel()}:${CONTENT_ITEM}:1`;",
        "",
      ].join("\n"),
    );

    const badUiResults = await lgtmLinter.lintFiles([renderImportsUi]);
    expect(ruleIdsFrom(badUiResults)).toContain("import-x/no-restricted-paths");

    const badStepResults = await lgtmLinter.lintFiles([uiImportsStep]);
    expect(ruleIdsFrom(badStepResults)).toContain("import-x/no-restricted-paths");

    const goodUiResults = await lgtmLinter.lintFiles([uiImportsAllowed]);
    expect(ruleIdsFrom(goodUiResults)).toEqual([]);
  }, 15_000);

  it("forbids import.meta.env outside src/platform/target.ts", async () => {
    const code = "export const mode = import.meta.env.MODE;\n";

    const mainResults = await lgtmLinter.lintText(code, {
      filePath: resolve(LGTM_ROOT, "src/main.ts"),
    });
    expect(ruleIdsFrom(mainResults)).toContain("no-restricted-syntax");

    const targetResults = await lgtmLinter.lintText(code, {
      filePath: resolve(LGTM_ROOT, "src/platform/target.ts"),
    });
    expect(ruleIdsFrom(targetResults)).not.toContain("no-restricted-syntax");
  });

  it("enforces switch exhaustiveness checking on discriminated unions", async () => {
    const code = [
      'type Color = "red" | "blue";',
      "export function label(c: Color): string {",
      '  switch (c) { case "red": return "r"; }',
      '  return "other";',
      "}",
      "",
    ].join("\n");
    const results = await lgtmLinter.lintText(code, {
      filePath: resolve(LGTM_ROOT, "src/core/assert.ts"),
    });
    expect(ruleIdsFrom(results)).toContain("@typescript-eslint/switch-exhaustiveness-check");
  });
});
