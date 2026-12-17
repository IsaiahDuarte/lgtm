import { add, ctx } from "./hunks-lines";
import type { HunkTemplateDef } from "./schemas";

/** Act 1 config, env, client, logging, and background-job hunk templates. */
export const ACT1_CONFIG_HUNKS = [
  {
    id: "ht-act1-config-vite",
    filePathTemplate: "vite.config.ts",
    act: 1,
    tags: ["config"],
    cleanLines: [
      add('import react from "@vitejs/plugin-react";'),
      ctx(""),
      ctx("export default defineConfig({"),
      ctx("  plugins: [react()],"),
      add('  server: { port: 5173, proxy: { "/api": "http://localhost:8787" } },'),
      add('  build: { sourcemap: true, target: "es2022" },'),
      add("  define: { __PORTAL_VERSION__: JSON.stringify(pkg.version) },"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 6,
        buggyText: '  define: { __PAYMENTS_KEY__: JSON.stringify("sk_live_demo_9f2a") },',
        tell: "A live key in define. Vite inlines it into every client bundle.",
      },
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import react from "@vitejs/plugin-react-turbo";',
        tell: "plugin-react-turbo is not real. Turbo is just a vibe.",
      },
    ],
  },
  {
    id: "ht-act1-config-env",
    filePathTemplate: "src/server/env.ts",
    act: 1,
    tags: ["config", "schema"],
    cleanLines: [
      ctx("const Env = z.object({"),
      ctx("  DATABASE_URL: z.string().url(),"),
      add("  MAILER_API_KEY: z.string().min(1),"),
      add("  SSO_CLIENT_SECRET: z.string().min(1),"),
      ctx("});"),
      ctx(""),
      ctx("export const env = Env.parse(process.env);"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 3,
        buggyText: '  SSO_CLIENT_SECRET: z.string().default("bluefin_dev_key_42"),',
        tell: "A default secret. Prod will silently run on the dev key.",
      },
      {
        bugType: "type_escape",
        lineIndex: 6,
        buggyKind: "add",
        buggyText: "export const env = process.env as unknown as z.infer<typeof Env>;",
        tell: "Skips parsing. Missing env vars become undefined at 3 am.",
      },
    ],
  },
  {
    id: "ht-act1-config-flags",
    filePathTemplate: "src/config/flags.ts",
    act: 1,
    tags: ["config"],
    cleanLines: [
      ctx("export const FLAGS = {"),
      ctx("  newClaimsTable: true,"),
      add('  darkMode: env.ENABLE_DARK_MODE === "true",'),
      add("  bulkApprove: false,"),
      ctx("} as const satisfies Record<string, boolean>;"),
    ],
    bugVariants: [
      {
        bugType: "agent_wandered",
        lineIndex: 3,
        buggyText: "  payrollAutoRun: true, // seemed related",
        tell: "Ticket was a flag. Diff rewrites infra/terraform/prod.tf (+412 −388).",
        filePathOverride: "infra/terraform/prod.tf",
        diffStatOverride: { added: 412, removed: 388 },
      },
    ],
  },
  {
    id: "ht-act1-config-retry",
    filePathTemplate: "src/lib/{{fnName}}-safely.ts",
    act: 1,
    tags: ["config", "api"],
    cleanLines: [
      add('import { retry } from "../lib/retry";'),
      ctx(""),
      add("export async function {{fnName}}Safely(...args: Parameters<typeof {{fnName}}>) {"),
      add("  return retry(() => {{fnName}}(...args), { attempts: 3, backoffMs: 250 });"),
      add("}"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { retryWithMagic as retry } from "@utils/pro-retry";',
        tell: "@utils/pro-retry does not exist. retryWithMagic, sadly, neither.",
      },
      {
        bugType: "stub",
        lineIndex: 3,
        buggyText: '  throw new Error("TODO: implement");',
        tell: "A TODO that throws. In prod. On submit.",
      },
    ],
  },
  {
    id: "ht-act1-config-logger",
    filePathTemplate: "src/server/logger.ts",
    act: 1,
    tags: ["config"],
    cleanLines: [
      ctx("export const logger = pino({"),
      ctx('  level: env.LOG_LEVEL ?? "info",'),
      add('  redact: ["req.headers.authorization", "*.claimantEmail"],'),
      add('  transport: env.NODE_ENV === "development" ? { target: "pino-pretty" } : undefined,'),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "agent_wandered",
        lineIndex: 3,
        buggyText: '  transport: { target: "pino-pretty" }, // also simplified session cookies',
        tell: "A logging ticket that rewrote src/auth/session.ts (+412 −388).",
        filePathOverride: "src/auth/session.ts",
        diffStatOverride: { added: 412, removed: 388 },
      },
    ],
  },
  {
    id: "ht-act1-config-api-client",
    filePathTemplate: "src/lib/api.ts",
    act: 1,
    tags: ["config", "api"],
    cleanLines: [
      ctx("export const api = ky.create({"),
      ctx("  prefixUrl: env.PORTAL_API_URL,"),
      add("  headers: { Authorization: `Bearer ${session.token}` },"),
      add("  timeout: 10_000,"),
      add('  retry: { limit: 2, methods: ["get"] },'),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 2,
        buggyText: '  headers: { Authorization: "Bearer dev_token_123" },',
        tell: "Hardcoded dev token. Every user is now the dev account.",
      },
    ],
  },
  {
    id: "ht-act1-config-vitest",
    filePathTemplate: "vitest.config.ts",
    act: 1,
    tags: ["config", "test"],
    cleanLines: [
      ctx("export default defineConfig({"),
      ctx("  test: {"),
      add('    environment: "jsdom",'),
      add('    coverage: { provider: "v8", thresholds: { lines: 80 } },'),
      add('    include: ["src/**/*.test.{ts,tsx}"],'),
      ctx("  },"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "deleted_tests",
        lineIndex: 3,
        buggyText: '    coverage: { provider: "v8", thresholds: { lines: 0 } },',
        tell: "Coverage threshold: 0. CI will never complain again.",
      },
      {
        bugType: "deleted_tests",
        lineIndex: 4,
        buggyText: '    include: ["src/**/*.test.{ts,tsx}"], exclude: ["src/server/claims/**"],',
        tell: "Excludes every claims test. Suite runs in 0.2 s now.",
      },
    ],
  },
  {
    id: "ht-act1-config-digest-job",
    filePathTemplate: "src/jobs/daily-digest.ts",
    act: 1,
    tags: ["config", "api"],
    cleanLines: [
      ctx("export async function sendDailyDigest() {"),
      add('  const adjusters = await db.user.findMany({ where: { role: "adjuster" } });'),
      add('  const counts = await db.{{entity}}.groupBy({ by: ["adjusterId"], _count: true });'),
      add("  for (const adjuster of adjusters) {"),
      add("    const count = counts.find((c) => c.adjusterId === adjuster.id)?._count ?? 0;"),
      add('    await queue.enqueue("digest-email", { to: adjuster.email, count });'),
      add("  }"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 4,
        buggyText:
          "    const count = await db.{{entity}}.count({ where: { adjusterId: adjuster.id } });",
        tell: "One COUNT query per adjuster, inside the loop. Hi, N+1.",
      },
      {
        bugType: "null_check",
        lineIndex: 4,
        buggyText: "    const count = counts.find((c) => c.adjusterId === adjuster.id)._count;",
        tell: ".find() is undefined for adjusters with zero claims.",
      },
      {
        bugType: "missing_await",
        lineIndex: 5,
        buggyText: '    queue.enqueue("digest-email", { to: adjuster.email, count });',
        tell: "enqueue not awaited. The job exits before the queue hears it.",
      },
    ],
  },
  {
    id: "ht-act1-config-error-handler",
    filePathTemplate: "src/server/middleware/error-handler.ts",
    act: 1,
    tags: ["config", "api"],
    cleanLines: [
      ctx("export function errorHandler(err: unknown, req: Request, res: Response) {"),
      add("  const status = err instanceof HttpError ? err.status : 500;"),
      add('  logger.error({ err, path: req.path }, "request failed");'),
      add('  res.status(status).json({ error: status === 500 ? "Internal error" : String(err) });'),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 1,
        buggyText: "  const status = (err as any).status ?? 500;",
        tell: "err as any. Status could be a string, an object, a vibe.",
      },
      {
        bugType: "stub",
        lineIndex: 1,
        buggyText: "  const status = 500; // stub: map errors properly later",
        tell: "Every error is a 500 now, including 404s.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
