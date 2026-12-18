import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cspPlugin, injectCspIntoHtml, STRICT_CSP } from "./csp-plugin";
import {
  collectPrecacheUrls,
  computePrecacheHash,
  renderServiceWorker,
  swManifestPlugin,
} from "./sw-manifest-plugin";

const SAMPLE_TEMPLATE = [
  'const CACHE_NAME = "__CACHE_VERSION__";',
  "const PRECACHE_URLS = /* __PRECACHE_URLS__ */ [];",
].join("\n");

function withTempDist(run: (distDir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "lgtm-sw-test-"));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("sw-manifest-plugin and csp-plugin", () => {
  it("applies swManifestPlugin and cspPlugin only during builds", () => {
    expect(swManifestPlugin("web").apply).toBe("build");
    expect(swManifestPlugin("android").apply).toBe("build");
    expect(cspPlugin().apply).toBe("build");

    const sampleHtml = '<head>\n    <meta charset="UTF-8" />\n  </head>';
    const transformed = injectCspIntoHtml(sampleHtml);
    expect(transformed).toContain(
      `<meta http-equiv="Content-Security-Policy" content="${STRICT_CSP}" />`,
    );
    expect(STRICT_CSP).toContain("connect-src 'self' https://lgtm-api.onlyadmins.net");
    expect(STRICT_CSP).toContain("form-action 'none'");
    expect(() => injectCspIntoHtml("<head></head>")).toThrow(
      "index.html is missing required marker",
    );
  });

  it("hashes actual file bytes so edits to unhashed files bust the cache version", () => {
    withTempDist((distDir) => {
      writeFileSync(join(distDir, "index.html"), "<html>v1</html>", "utf8");
      writeFileSync(join(distDir, "manifest.webmanifest"), '{"name":"LGTM"}', "utf8");
      const urls = ["./", "./index.html", "./manifest.webmanifest"];

      const hashBefore = computePrecacheHash(distDir, urls);
      writeFileSync(join(distDir, "index.html"), "<html>v2</html>", "utf8");
      const hashAfterHtmlEdit = computePrecacheHash(distDir, urls);
      writeFileSync(join(distDir, "manifest.webmanifest"), '{"name":"LGTM 2"}', "utf8");
      const hashAfterManifestEdit = computePrecacheHash(distDir, urls);

      expect(hashAfterHtmlEdit).not.toBe(hashBefore);
      expect(hashAfterManifestEdit).not.toBe(hashAfterHtmlEdit);
    });
  });

  it("throws when sw.js placeholders or precached files are missing", () => {
    withTempDist((distDir) => {
      writeFileSync(join(distDir, "index.html"), "<html>ok</html>", "utf8");
      const urls = ["./", "./index.html"];

      expect(() =>
        renderServiceWorker("const PRECACHE_URLS = /* __PRECACHE_URLS__ */ [];", distDir, urls),
      ).toThrow("__CACHE_VERSION__");
      expect(() =>
        renderServiceWorker('const CACHE_NAME = "__CACHE_VERSION__";', distDir, urls),
      ).toThrow("/* __PRECACHE_URLS__ */ []");
      expect(() => computePrecacheHash(distDir, ["./missing.js"])).toThrow(
        "Precached asset missing",
      );
    });
  });

  it("preserves dollar-sign replacement sequences verbatim in rendered URLs", () => {
    withTempDist((distDir) => {
      writeFileSync(join(distDir, "index.html"), "<html>ok</html>", "utf8");
      writeFileSync(join(distDir, "chunk-$&-v1.js"), "console.log(1);", "utf8");
      const urls = ["./", "./chunk-$&-v1.js", "./index.html"];

      const rendered = renderServiceWorker(SAMPLE_TEMPLATE, distDir, urls);
      expect(rendered).toContain("./chunk-$&-v1.js");
      expect(rendered).not.toContain("__CACHE_VERSION__");
      expect(rendered).not.toContain("/* __PRECACHE_URLS__ */");
    });
  });

  it("precaches bundled woff2 fonts from dist/fonts and skips non-font files", () => {
    withTempDist((distDir) => {
      writeFileSync(join(distDir, "index.html"), "<html>ok</html>", "utf8");
      mkdirSync(join(distDir, "fonts"), { recursive: true });
      const fontFiles = [
        "IBMPlexMono-Bold-Latin1.woff2",
        "IBMPlexMono-Medium-Latin1.woff2",
        "IBMPlexSans-Regular-Latin1.woff2",
        "IBMPlexSans-SemiBold-Latin1.woff2",
      ];
      for (const file of fontFiles) {
        writeFileSync(join(distDir, "fonts", file), `woff2:${file}`, "utf8");
      }
      writeFileSync(join(distDir, "fonts", "OFL.txt"), "license", "utf8");

      const urls = collectPrecacheUrls(distDir, []);
      for (const file of fontFiles) {
        expect(urls).toContain(`./fonts/${file}`);
      }
      expect(urls).not.toContain("./fonts/OFL.txt");

      const rendered = renderServiceWorker(SAMPLE_TEMPLATE, distDir, urls);
      for (const file of fontFiles) {
        expect(rendered).toContain(`./fonts/${file}`);
      }
    });
  });
});
