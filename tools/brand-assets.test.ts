import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "..");
const PUB = resolve(ROOT, "public");
const RGB = 2;
const RGBA = 6;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPngIhdr(relPath: string): { w: number; h: number; colorType: number } {
  const bytes = readFileSync(resolve(ROOT, relPath));
  expect(bytes.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  return {
    w: bytes.readUInt32BE(16),
    h: bytes.readUInt32BE(20),
    colorType: bytes.readUInt8(25),
  };
}

describe("brand assets", () => {
  it.each([
    ["public/icons/apple-touch-icon.png", 180, 180, RGB],
    ["public/icons/icon-maskable-512.png", 512, 512, RGB],
    ["public/icons/og-card.png", 1200, 630, RGB],
    ["public/icons/icon-192.png", 192, 192, RGBA],
    ["public/icons/icon-512.png", 512, 512, RGBA],
  ] as const)("%s is %ix%i with colour type %i", (relPath, w, h, colorType) => {
    expect(readPngIhdr(relPath)).toEqual({ w, h, colorType });
  });

  it("favicon.ico holds 16 and 32 PNG entries", () => {
    const bytes = readFileSync(resolve(PUB, "favicon.ico"));
    expect([
      bytes.readUInt16LE(2),
      bytes.readUInt16LE(4),
      bytes.readUInt8(6),
      bytes.readUInt8(22),
    ]).toEqual([1, 2, 16, 32]);
    const offset16 = bytes.readUInt32LE(18);
    const offset32 = bytes.readUInt32LE(34);
    expect(bytes.subarray(offset16, offset16 + 8).equals(PNG_SIGNATURE)).toBe(true);
    expect(bytes.subarray(offset32, offset32 + 8).equals(PNG_SIGNATURE)).toBe(true);
  });

  it("removes obsolete public/icons/favicon-32x32.png", () => {
    expect(existsSync(resolve(PUB, "icons/favicon-32x32.png"))).toBe(false);
  });

  it("manifest icons exist under public/ and include a maskable 512 icon", () => {
    const raw: unknown = JSON.parse(readFileSync(resolve(PUB, "manifest.webmanifest"), "utf8"));
    expect(isRecord(raw)).toBe(true);
    if (!isRecord(raw)) return;
    expect(raw).toMatchObject({
      name: "LGTM — Prompt, review, ship to prod",
      short_name: "LGTM",
      description: "Prompt, review, ship to prod — an incremental game about vibe coding.",
      background_color: "#0d0e11",
      theme_color: "#121317",
    });

    const icons = raw["icons"];
    expect(Array.isArray(icons)).toBe(true);
    if (!Array.isArray(icons)) return;
    expect(icons.length).toBeGreaterThanOrEqual(4);

    let hasMaskable512 = false;
    for (const entry of icons) {
      expect(isRecord(entry)).toBe(true);
      if (!isRecord(entry)) continue;
      const src = entry["src"];
      expect(typeof src).toBe("string");
      if (typeof src !== "string") continue;
      const rel = src.replace(/^\.\//, "");
      expect(existsSync(resolve(PUB, rel)), `missing manifest icon: ${src}`).toBe(true);
      if (entry["purpose"] === "maskable" && entry["sizes"] === "512x512") {
        hasMaskable512 = true;
      }
    }
    expect(hasMaskable512).toBe(true);
  });

  it("public/icons/app.svg and favicon.svg match their design/brand masters", () => {
    for (const file of ["app.svg", "favicon.svg"] as const) {
      expect(readFileSync(resolve(PUB, "icons", file), "utf8")).toBe(
        readFileSync(resolve(ROOT, "design/brand", file), "utf8"),
      );
    }
  });
});
