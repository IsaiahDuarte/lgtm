import { add, ctx } from "./hunks-lines";
import type { HunkTemplateDef } from "./schemas";

/** Act 1 Zod schema, ORM query, migration, audit, and database client hunk templates. */
export const ACT1_DATA_HUNKS = [
  {
    id: "ht-act1-claim-lookup",
    filePathTemplate: "src/server/{{entityPlural}}/{{entity}}-lookup.ts",
    act: 1,
    tags: ["api", "schema"],
    cleanLines: [
      ctx("export async function {{fnName}}(id: string) {"),
      add("  const record = await db.{{entity}}.findUnique({ where: { id } });"),
      add("  return record?.{{field}} ?? null;"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "null_check",
        lineIndex: 2,
        buggyText: "  return record.{{field}};",
        tell: "record can be null. findUnique said so. In the type. Right there.",
      },
    ],
  },
  {
    id: "ht-act1-data-zod-input",
    filePathTemplate: "src/schemas/{{entity}}.ts",
    act: 1,
    tags: ["schema"],
    cleanLines: [
      add('import { z } from "zod";'),
      ctx(""),
      add("export const {{entityType}}Input = z.object({"),
      add("  policyNumber: z.string().regex(/^BF-\\d{8}$/),"),
      add("  amountCents: z.number().int().positive(),"),
      add("  incidentDate: z.coerce.date().max(new Date()),"),
      add("  description: z.string().min(10).max(5000),"),
      add("});"),
      add("export type {{entityType}}Input = z.infer<typeof {{entityType}}Input>;"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { z, autoValidate } from "zod/magic";',
        tell: "zod/magic is not a thing. Neither is autoValidate.",
      },
      {
        bugType: "type_escape",
        lineIndex: 8,
        buggyText: "export type {{entityType}}Input = any;",
        tell: "The inferred type got replaced with any. Bold.",
      },
    ],
  },
  {
    id: "ht-act1-data-drizzle-table",
    filePathTemplate: "src/db/schema/{{entityPlural}}.ts",
    act: 1,
    tags: ["schema"],
    cleanLines: [
      add('import { createId } from "@paralleldrive/cuid2";'),
      ctx(""),
      add('export const {{entityPlural}} = pgTable("{{entityPlural}}", {'),
      add('  id: text("id").primaryKey().$defaultFn(() => createId()),'),
      add('  {{field}}: text("{{field}}").notNull(),'),
      add('  createdBy: text("created_by").notNull().references(() => users.id),'),
      add('  createdAt: timestamp("created_at").defaultNow().notNull(),'),
      add("});"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { createId } from "@paralleldrive/cuid3";',
        tell: "cuid3 does not exist. The model invented a major version.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 6,
        buggyText: '  payrollCutoff: timestamp("payroll_cutoff"), // moved here, cleaner',
        tell: "Diff header says src/legacy/mainframe-bridge.ts (+412 −388). Why.",
        filePathOverride: "src/legacy/mainframe-bridge.ts",
        diffStatOverride: { added: 412, removed: 388 },
      },
    ],
  },
  {
    id: "ht-act1-data-search",
    filePathTemplate: "src/server/{{entityPlural}}/{{fnName}}.ts",
    act: 1,
    tags: ["api", "schema"],
    cleanLines: [
      ctx("export async function {{fnName}}(filters: {{entityType}}Filters) {"),
      add("  return db.{{entity}}.findMany({"),
      add("    where: {"),
      add("      status: filters.status ?? undefined,"),
      add(
        '      {{field}}: filters.query ? { contains: filters.query, mode: "insensitive" } : undefined,',
      ),
      add("      createdAt: { gte: filters.from, lt: filters.to },"),
      add("    },"),
      add("    take: 100,"),
      add("  });"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 5,
        buggyText: "      createdAt: { gte: filters.from, lte: filters.to },",
        tell: "lte on an exclusive end date. Every range grabs one extra day.",
      },
      {
        bugType: "type_escape",
        lineIndex: 0,
        buggyKind: "add",
        buggyText: "export async function {{fnName}}(filters: any) {",
        tell: "filters: any. Any filter. Any at all.",
      },
    ],
  },
  {
    id: "ht-act1-data-migration",
    filePathTemplate: "db/migrations/0042_add_{{entity}}_{{field}}.ts",
    act: 1,
    tags: ["schema"],
    cleanLines: [
      ctx("export async function up(db: Kysely<unknown>) {"),
      add("  await db.schema"),
      add('    .alterTable("{{entityPlural}}")'),
      add('    .addColumn("{{field}}", "text")'),
      add("    .execute();"),
      add(
        '  await db.schema.createIndex("{{entityPlural}}_{{field}}_idx").on("{{entityPlural}}").execute();',
      ),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 5,
        buggyText:
          '  db.schema.createIndex("{{entityPlural}}_{{field}}_idx").on("{{entityPlural}}").execute();',
        tell: "Index creation not awaited. The migration 'finishes' without it.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 2,
        buggyText: '    .alterTable("payroll_runs")',
        tell: "A claims migration that alters payroll_runs (+412 −388). Not our table.",
        filePathOverride: "db/migrations/0043_payroll_runs.ts",
        diffStatOverride: { added: 412, removed: 388 },
      },
    ],
  },
  {
    id: "ht-act1-data-demo-seed",
    filePathTemplate: "scripts/seed-demo.ts",
    act: 1,
    tags: ["schema", "config"],
    cleanLines: [
      ctx("export async function {{fnName}}() {"),
      add("  const fixtures = Array.from({ length: 25 }, (_, i) => makeDemo{{entityType}}(i));"),
      add("  for (let i = 0; i < fixtures.length; i++) {"),
      add("    fixtures[i].{{field}} = DEMO_NAMES[i % DEMO_NAMES.length];"),
      add("  }"),
      add("  await db.{{entity}}.createMany({ data: fixtures });"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText: "  for (let i = 0; i <= fixtures.length; i++) {",
        tell: "<= walks one past the end. fixtures[25] is undefined.",
      },
      {
        bugType: "n_plus_one",
        lineIndex: 5,
        buggyText:
          "  for (const fixture of fixtures) await db.{{entity}}.create({ data: fixture });",
        tell: "25 sequential inserts instead of one createMany.",
      },
      {
        bugType: "stub",
        lineIndex: 5,
        buggyText: "  return fixtures; // stub: wire up the db later",
        tell: "Never writes to the db. The demo will be very clean. And empty.",
      },
    ],
  },
  {
    id: "ht-act1-data-db-pool",
    filePathTemplate: "src/server/db/pool.ts",
    act: 1,
    tags: ["config"],
    cleanLines: [
      add('import { Pool } from "pg";'),
      ctx(""),
      add("export const pool = new Pool({"),
      add("  connectionString: env.DATABASE_URL,"),
      add("  max: 10,"),
      add("  idleTimeoutMillis: 30_000,"),
      add("});"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 3,
        buggyText:
          '  connectionString: "postgres://admin:hunter2@prod-db.bluefin.internal/claims",',
        tell: "Prod database password, hardcoded. It's hunter2.",
      },
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { Pool } from "pg-turbo-pool";',
        tell: "pg-turbo-pool is not a package. It sounds fast though.",
      },
    ],
  },
  {
    id: "ht-act1-api-audit-recorder",
    filePathTemplate: "src/server/audit/{{fnName}}.ts",
    act: 1,
    tags: ["api", "schema"],
    cleanLines: [
      ctx("export async function {{fnName}}(tx: Tx, change: ClaimChange) {"),
      add("  const {{entity}} = await tx.{{entity}}.create({"),
      add("    data: { claimId: change.claimId, actorId: change.actorId, diff: change.diff },"),
      add("  });"),
      add('  await events.publish("audit.recorded", { id: {{entity}}.id });'),
      add("  return {{entity}};"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 4,
        buggyText: '  events.publish("audit.recorded", { id: {{entity}}.id });',
        tell: "Publish not awaited. The transaction may close first.",
      },
      {
        bugType: "type_escape",
        lineIndex: 2,
        buggyText:
          "    data: { claimId: change.claimId, actorId: change.actorId, diff: change.diff as any },",
        tell: "diff cast to any. The audit log now accepts literally anything.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
