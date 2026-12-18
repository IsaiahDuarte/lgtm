import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

const CACHE_VERSION_PLACEHOLDER = "__CACHE_VERSION__";
const PRECACHE_URLS_PLACEHOLDER = "/* __PRECACHE_URLS__ */ []";

/** Manifest chunk metadata extracted from Vite's build manifest. */
export interface ManifestChunk {
  readonly file: string;
  readonly css?: readonly string[];
  readonly assets?: readonly string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parseManifest(raw: string): readonly ManifestChunk[] {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) {
    throw new Error("Vite build manifest must be a JSON object");
  }

  const chunks: ManifestChunk[] = [];
  for (const entry of Object.values(parsed)) {
    if (!isRecord(entry) || typeof entry["file"] !== "string") continue;
    const css = isStringArray(entry["css"]) ? entry["css"] : [];
    const assets = isStringArray(entry["assets"]) ? entry["assets"] : [];
    chunks.push({ file: entry["file"], css, assets });
  }
  return chunks;
}

function collectManifestIcons(distDir: string): readonly string[] {
  const webManifestPath = resolve(distDir, "manifest.webmanifest");
  if (!existsSync(webManifestPath)) return [];
  const parsed: unknown = JSON.parse(readFileSync(webManifestPath, "utf8"));
  if (!isRecord(parsed) || !Array.isArray(parsed["icons"])) return [];

  const icons: string[] = [];
  for (const icon of parsed["icons"]) {
    if (!isRecord(icon) || typeof icon["src"] !== "string") continue;
    const normalized = icon["src"].replace(/^\.\//, "");
    if (existsSync(resolve(distDir, normalized))) {
      icons.push(`./${normalized}`);
    }
  }
  return icons;
}

function collectBundledFonts(distDir: string): readonly string[] {
  const fontsDir = resolve(distDir, "fonts");
  if (!existsSync(fontsDir)) return [];
  return readdirSync(fontsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".woff2"))
    .map((entry) => `./fonts/${entry.name}`)
    .sort();
}

/** Collects every precached URL for dist/sw.js from Vite's manifest, web manifest icons, and bundled fonts. */
export function collectPrecacheUrls(
  distDir: string,
  chunks: readonly ManifestChunk[],
): readonly string[] {
  const urls = new Set<string>(["./", "./index.html"]);
  if (existsSync(resolve(distDir, "manifest.webmanifest"))) {
    urls.add("./manifest.webmanifest");
  }
  for (const iconUrl of collectManifestIcons(distDir)) {
    urls.add(iconUrl);
  }
  for (const fontUrl of collectBundledFonts(distDir)) {
    urls.add(fontUrl);
  }
  for (const chunk of chunks) {
    urls.add(`./${chunk.file}`);
    for (const cssFile of chunk.css ?? []) urls.add(`./${cssFile}`);
    for (const assetFile of chunk.assets ?? []) urls.add(`./${assetFile}`);
  }
  return [...urls].sort();
}

function resolvePrecachedFilePath(distDir: string, url: string): string {
  const relativePath = url === "./" ? "index.html" : url.replace(/^\.\//, "");
  return resolve(distDir, relativePath);
}

/** Computes a content-based SHA-256 cache hash across the actual bytes of every precached asset. */
export function computePrecacheHash(distDir: string, urls: readonly string[]): string {
  const hash = createHash("sha256");
  for (const url of urls) {
    const filePath = resolvePrecachedFilePath(distDir, url);
    if (!existsSync(filePath)) {
      throw new Error(`Precached asset missing from dist/: ${url} (${filePath})`);
    }
    hash.update(url);
    hash.update("\0");
    hash.update(readFileSync(filePath));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 12);
}

/** Renders sw.js from template with validated placeholders and content-hashed cache version. */
export function renderServiceWorker(
  template: string,
  distDir: string,
  urls: readonly string[],
): string {
  if (!template.includes(CACHE_VERSION_PLACEHOLDER)) {
    throw new Error(`sw.js template is missing placeholder: ${CACHE_VERSION_PLACEHOLDER}`);
  }
  if (!template.includes(PRECACHE_URLS_PLACEHOLDER)) {
    throw new Error(`sw.js template is missing placeholder: ${PRECACHE_URLS_PLACEHOLDER}`);
  }

  const cacheVersion = `lgtm-${computePrecacheHash(distDir, urls)}`;
  const serializedUrls = JSON.stringify(urls, null, 2);

  return template
    .replace(CACHE_VERSION_PLACEHOLDER, () => cacheVersion)
    .replace(PRECACHE_URLS_PLACEHOLDER, () => serializedUrls);
}

/** Vite build-only plugin that generates dist/sw.js from Vite's build manifest for web builds. */
export function swManifestPlugin(mode: string): Plugin {
  let rootDir = process.cwd();
  let outDir = "dist";

  return {
    name: "lgtm-sw-manifest",
    apply: "build",
    configResolved(config) {
      rootDir = config.root;
      outDir = config.build.outDir;
    },
    closeBundle() {
      const distDir = resolve(rootDir, outDir);
      const swOutPath = resolve(distDir, "sw.js");
      if (mode === "android") {
        if (existsSync(swOutPath)) rmSync(swOutPath);
        return;
      }

      const manifestPath = resolve(distDir, ".vite/manifest.json");
      const swTemplatePath = resolve(rootDir, "sw.js");
      if (!existsSync(manifestPath)) {
        throw new Error(`Vite build manifest missing at ${manifestPath}`);
      }
      if (!existsSync(swTemplatePath)) {
        throw new Error(`Service worker template missing at ${swTemplatePath}`);
      }

      const chunks = parseManifest(readFileSync(manifestPath, "utf8"));
      const urls = collectPrecacheUrls(distDir, chunks);
      const template = readFileSync(swTemplatePath, "utf8");
      const rendered = renderServiceWorker(template, distDir, urls);

      writeFileSync(swOutPath, rendered, "utf8");
    },
  };
}
