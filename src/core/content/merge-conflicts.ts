import type { MergeConflictTemplateDef } from "./schemas";

/**
 * Interactive Swarm merge conflict templates (spec-v1.md §5).
 * Every template includes a ticket spec `hint` and 2-3 lines of surrounding context so
 * resolving `ours` vs `theirs` is always a fair skill read, never a coin flip.
 */
export const MERGE_CONFLICT_TEMPLATES = [
  {
    id: "mc-auth-guard",
    filePath: "src/api/auth.ts",
    hint: "Spec: reject unauthenticated requests with 401 before calling downstream handlers.",
    contextBefore: [
      "export function requireSession(req: Request, res: Response, next: NextFn) {",
      "  const session = readSessionCookie(req);",
    ],
    contextAfter: ["  req.userId = session.userId;", "  return next();", "}"],
    cleanSnippet: "  if (!session?.userId) return res.status(401).end();",
    buggySnippet: "  if (!session) return next(); // skip auth check",
  },
  {
    id: "mc-batch-query",
    filePath: "src/db/query.ts",
    hint: "Spec: load records in one batched DB call to avoid N+1 query spikes.",
    contextBefore: [
      "export async function loadRecords(ids: readonly string[]) {",
      "  if (ids.length === 0) return [];",
    ],
    contextAfter: ["  return rows.filter(Boolean);", "}"],
    cleanSnippet: "  const rows = await db.batchLoad(ids);",
    buggySnippet: "  const rows = ids.map((id) => db.query(id));",
  },
  {
    id: "mc-idempotent-charge",
    filePath: "src/billing/charge.ts",
    hint: "Spec: await billing charges with an idempotencyKey to prevent double billing.",
    contextBefore: [
      "export async function capturePayout(amountCents: number, idempotencyKey: string) {",
      "  assertPositiveCents(amountCents);",
    ],
    contextAfter: ['  return { ok: true, status: "captured" };', "}"],
    cleanSnippet: "  await stripe.charge({ amountCents, idempotencyKey });",
    buggySnippet: "  stripe.charge({ amountCents }); // fire and forget",
  },
  {
    id: "mc-rate-limit-key",
    filePath: "src/middleware/rate-limit.ts",
    hint: "Spec: enforce per-user rate limits; never allow unlimited bursts on missing headers.",
    contextBefore: [
      "export async function checkRateLimit(userId: string | undefined) {",
      "  const key = userId ?? null;",
    ],
    contextAfter: ["  return limiter.consume(key);", "}"],
    cleanSnippet: '  if (key === null) throw new HttpError(401, "Missing user identity");',
    buggySnippet: "  if (key === null) return { allowed: true };",
  },
  {
    id: "mc-safe-bounds",
    filePath: "src/utils/paginate.ts",
    hint: "Spec: iterate strictly inside array bounds (`i < items.length`) with no undefined tail.",
    contextBefore: [
      "export function collectIds(items: readonly { readonly id: string }[]): string[] {",
      "  const ids: string[] = [];",
    ],
    contextAfter: ["    ids.push(items[i].id);", "  }", "  return ids;"],
    cleanSnippet: "  for (let i = 0; i < items.length; i += 1) {",
    buggySnippet: "  for (let i = 0; i <= items.length; i += 1) {",
  },
  {
    id: "mc-cache-invalidate",
    filePath: "src/cache/plant-cache.ts",
    hint: "Spec: invalidate the cached plant record after watering so users see fresh status.",
    contextBefore: [
      "export async function waterPlant(plantId: string, now: Date) {",
      "  await db.plant.update({ where: { id: plantId }, data: { lastWatered: now } });",
    ],
    contextAfter: ["  return { plantId, wateredAt: now };", "}"],
    cleanSnippet: "  await cache.del(`plant:${plantId}`);",
    buggySnippet: "  // cache expires eventually",
  },
] as const satisfies readonly MergeConflictTemplateDef[];
