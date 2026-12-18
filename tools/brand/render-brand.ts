/** Renders brand rasters from design/brand/* masters into public/. Run: npm run brand */
import { copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import type { Browser } from "@playwright/test";

const ROOT = resolve(import.meta.dirname, "../..");
const SRC = resolve(ROOT, "design/brand");
const PUB = resolve(ROOT, "public");

interface Job {
  readonly src: string;
  readonly out: string;
  readonly size: readonly [number, number];
  readonly opaque: boolean;
  readonly html?: boolean;
}

const JOBS: readonly Job[] = [
  { src: "favicon.svg", out: "icons/favicon-16.tmp.png", size: [16, 16], opaque: false },
  { src: "favicon.svg", out: "icons/favicon-32.tmp.png", size: [32, 32], opaque: false },
  { src: "icon-maskable.svg", out: "icons/apple-touch-icon.png", size: [180, 180], opaque: true },
  { src: "app.svg", out: "icons/icon-192.png", size: [192, 192], opaque: false },
  { src: "app.svg", out: "icons/icon-512.png", size: [512, 512], opaque: false },
  { src: "icon-maskable.svg", out: "icons/icon-maskable-512.png", size: [512, 512], opaque: true },
  { src: "og-card.html", out: "icons/og-card.png", size: [1200, 630], opaque: true, html: true },
];

async function renderJob(browser: Browser, job: Job): Promise<void> {
  const [width, height] = job.size;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const file = resolve(SRC, job.src);
  if (job.html === true) {
    await page.goto(pathToFileURL(file).href);
  } else {
    const svg = readFileSync(file, "utf8");
    const css = `html,body{margin:0;background:transparent}svg{display:block;width:${String(width)}px;height:${String(height)}px}`;
    await page.setContent(`<style>${css}</style>${svg}`);
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.screenshot({ path: resolve(PUB, job.out), omitBackground: !job.opaque, type: "png" });
  await page.close();
}

/** PNG-in-ICO container (Vista+); zero external dependencies. */
function buildIco(entries: readonly { readonly size: number; readonly png: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(({ size, png }, index) => {
    const o = 6 + 16 * index;
    head.writeUInt8(size, o);
    head.writeUInt8(size, o + 1);
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(png.length, o + 8);
    head.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...entries.map((entry) => entry.png)]);
}

async function main(): Promise<void> {
  copyFileSync(resolve(SRC, "app.svg"), resolve(PUB, "icons/app.svg"));
  copyFileSync(resolve(SRC, "favicon.svg"), resolve(PUB, "icons/favicon.svg"));
  const browser = await chromium.launch();
  try {
    for (const job of JOBS) await renderJob(browser, job);
  } finally {
    await browser.close();
  }
  const tmp16 = resolve(PUB, "icons/favicon-16.tmp.png");
  const tmp32 = resolve(PUB, "icons/favicon-32.tmp.png");
  const icoBuffer = buildIco([
    { size: 16, png: readFileSync(tmp16) },
    { size: 32, png: readFileSync(tmp32) },
  ]);
  writeFileSync(resolve(PUB, "favicon.ico"), icoBuffer);
  rmSync(tmp16);
  rmSync(tmp32);
}

await main();
