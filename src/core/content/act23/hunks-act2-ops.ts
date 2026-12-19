import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 2 queue-worker, retry, cron, health-check, logging, and feature-flag hunk templates. */
export const ACT2_OPS_HUNKS = [
  {
    id: "ht-act2-ops-queue-worker",
    filePathTemplate: "src/workers/{{entity}}-worker.ts",
    act: 2,
    tags: ["api", "config"],
    cleanLines: [
      add('import { Worker } from "bullmq";'),
      ctx(""),
      add('export const {{entity}}Worker = new Worker("{{entityPlural}}", async (job) => {'),
      add("  const {{entity}} = await db.{{entity}}.findUnique({ where: { id: job.data.id } });"),
      add("  if (!{{entity}}) return job.discard();"),
      add("  await {{fnName}}({{entity}});"),
      add("}, { connection: redis, concurrency: 4 });"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { Worker } from "bullmq-serverless";',
        tell: "bullmq-serverless is not real. Neither is serverless Redis, emotionally.",
      },
      {
        bugType: "null_check",
        lineIndex: 4,
        buggyText: '  job.log("processing " + job.data.id);',
        tell: "Deleted rows used to be discarded. Now they crash the worker in a retry loop.",
      },
      {
        bugType: "missing_await",
        lineIndex: 5,
        buggyText: "  {{fnName}}({{entity}});",
        tell: "The job 'completes' instantly. The real work fails later with nobody listening.",
      },
    ],
  },
  {
    id: "ht-act2-ops-retry",
    filePathTemplate: "src/lib/with-retry.ts",
    act: 2,
    tags: ["api", "config"],
    cleanLines: [
      ctx("export async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {"),
      add("  for (let attempt = 1; attempt < attempts; attempt++) {"),
      add("    try {"),
      add("      return await fn();"),
      add("    } catch {"),
      add("      await sleep(2 ** attempt * 250);"),
      add("    }"),
      add("  }"),
      add("  return fn();"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 1,
        buggyText: "  for (let attempt = 1; attempt <= attempts; attempt++) {",
        tell: "<= plus the final call: four tries when you asked for three.",
      },
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: "      return fn();",
        tell: "return without await inside try: the rejection skips the catch. No retries, ever.",
      },
    ],
  },
  {
    id: "ht-act2-ops-handoff-cron",
    filePathTemplate: "src/jobs/on-call-handoff.ts",
    act: 2,
    tags: ["config", "api"],
    cleanLines: [
      ctx('export const onCallHandoff = cron("0 9 * * MON", async () => {'),
      add('  const rotation = await schedule.rotation("claims-api");'),
      add('  const open = await db.{{entity}}.findMany({ where: { status: "open" } });'),
      add("  await squawk.dm(rotation.incoming.userId, renderHandoff(rotation.outgoing, open));"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 2,
        buggyText:
          "  const open = await Promise.all(services.map((s) => db.{{entity}}.findMany({ where: { serviceId: s.id } })));",
        tell: "One query per service. After the layoffs, you own 31 services.",
      },
      {
        bugType: "stub",
        lineIndex: 3,
        buggyText: '  await squawk.dm(rotation.incoming.userId, "handoff: see last week");',
        tell: "The handoff is a placeholder. The new on-call learns about the Sev-2 from users.",
      },
    ],
  },
  {
    id: "ht-act2-ops-healthz",
    filePathTemplate: "src/server/routes/health.ts",
    act: 2,
    tags: ["api", "config"],
    cleanLines: [
      ctx('app.get("/healthz", async (_req, res) => {'),
      add(
        "  const [dbOk, redisOk, teraflopOk] = await Promise.all([pingDb(), pingRedis(), pingAi()]);",
      ),
      add("  const healthy = dbOk && redisOk;"),
      add("  res.status(healthy ? 200 : 503).json({ dbOk, redisOk, teraflopOk });"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 1,
        buggyText: "  const [dbOk, redisOk, teraflopOk] = [pingDb(), pingRedis(), pingAi()];",
        tell: "Promises are truthy. /healthz says 200 while the database is on fire.",
      },
      {
        bugType: "stub",
        lineIndex: 2,
        buggyText: "  const healthy = true; // keep the status page green for now",
        tell: "healthy is hardcoded. The status page has never been more confident.",
      },
    ],
  },
  {
    id: "ht-act2-ops-logger",
    filePathTemplate: "src/server/logger.ts",
    act: 2,
    tags: ["config"],
    cleanLines: [
      ctx("export const logger = pino({"),
      add('  level: env.LOG_LEVEL ?? "info",'),
      add('  redact: ["req.headers.authorization", "*.ssn", "*.policyNumber"],'),
      add('  base: { service: "claims-api", region: env.REGION },'),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 3,
        buggyText: '  base: { service: "claims-api", metricsKey: "dd_demo_key_0042" },',
        tell: "Every log line now carries the metrics key. So does everyone with log access.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 2,
        buggyText:
          '  redact: ["req.headers.authorization", "*.ssn"], // + reformatted policy engine',
        tell: "A logger tweak whose diff header says src/policy/engine.ts (+1204 −1187).",
        filePathOverride: "src/policy/engine.ts",
        diffStatOverride: { added: 1204, removed: 1187 },
      },
    ],
  },
  {
    id: "ht-act2-ops-agent-config",
    filePathTemplate: "teraflop.config.ts",
    act: 2,
    tags: ["config"],
    cleanLines: [
      ctx("export const agentConfig = {"),
      add('  model: "teraflop-mainframe",'),
      add('  autoAccept: env.YOLO_MODE === "true",'),
      add('  allowedPaths: ["src/**", "tests/**"],'),
      add("  maxFilesPerTask: 12,"),
      ctx("} satisfies TeraflopAgentConfig;"),
    ],
    bugVariants: [
      {
        bugType: "agent_wandered",
        lineIndex: 3,
        buggyText: '  allowedPaths: ["**"],',
        tell: "allowedPaths: ** and the diff header says scripts/deploy-prod.sh (+233 −219).",
        filePathOverride: "scripts/deploy-prod.sh",
        diffStatOverride: { added: 233, removed: 219 },
      },
      {
        bugType: "type_escape",
        lineIndex: 5,
        buggyKind: "add",
        buggyText: "} as any;",
        tell: "satisfies became as any. The config now accepts yoloLevel: 11.",
      },
    ],
  },
  {
    id: "ht-act2-ops-flag-eval",
    filePathTemplate: "src/server/flags/{{fnName}}.ts",
    act: 2,
    tags: ["api", "config"],
    cleanLines: [
      ctx("export function {{fnName}}(flag: {{entityType}}, userId: string): boolean {"),
      add("  if (!flag.{{field}}) return false;"),
      add("  const bucket = murmur3(`${flag.key}:${userId}`) % 100;"),
      add("  return bucket < flag.rolloutPct;"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 3,
        buggyText: "  return bucket <= flag.rolloutPct;",
        tell: "<=: a 0 % rollout still ships to 1 % of users. The flag that can't un-ship.",
      },
      {
        bugType: "type_escape",
        lineIndex: 0,
        buggyKind: "add",
        buggyText: "export function {{fnName}}(flag: any, userId: string): boolean {",
        tell: "flag: any. A typo in rolloutPct compiles and rolls out to NaN % of users.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
