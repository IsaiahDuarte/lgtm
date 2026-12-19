import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 2 Zod schema, Drizzle/Prisma query, migration, and data-ownership hunk templates. */
export const ACT2_DATA_HUNKS = [
  {
    id: "ht-act2-data-prompt-schema",
    filePathTemplate: "src/schemas/{{entity}}.ts",
    act: 2,
    tags: ["schema"],
    cleanLines: [
      add('import { z } from "zod";'),
      ctx(""),
      add("export const {{entityType}}Schema = z.object({"),
      add("  name: z.string().min(3).max(80),"),
      add("  {{field}}: z.string().max(MAX_PROMPT_CHARS),"),
      add("  tags: z.array(z.string()).max(10).default([]),"),
      add('  visibility: z.enum(["private", "team", "org"]),'),
      add("});"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { z } from "zod-ai";',
        tell: "zod-ai is not a package. Marcus asked if we could make it one.",
      },
      {
        bugType: "type_escape",
        lineIndex: 4,
        buggyText: "  {{field}}: z.any(),",
        tell: "z.any(): someone will paste a 40 MB prompt into this field. Someone will.",
      },
    ],
  },
  {
    id: "ht-act2-data-score-migration",
    filePathTemplate: "db/migrations/0107_add_{{entity}}_{{field}}.ts",
    act: 2,
    tags: ["schema"],
    cleanLines: [
      ctx("export async function up(db: Kysely<unknown>) {"),
      add("  await db.schema"),
      add('    .alterTable("{{entityPlural}}")'),
      add(
        '    .addColumn("{{field}}", "real", (col) => col.check(sql`{{field}} BETWEEN 0 AND 1`))',
      ),
      add("    .execute();"),
      add(
        '  await db.schema.createIndex("idx_{{field}}").on("{{entityPlural}}").column("{{field}}").execute();',
      ),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 1,
        buggyText: "  db.schema",
        tell: "The ALTER isn't awaited. The index build races a column that doesn't exist yet.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 5,
        buggyText: "  await dropLegacyPayrollTables(db); // cleanup while I was in here",
        tell: "A score-column migration that deletes 914 lines of the payroll schema.",
        filePathOverride: "db/migrations/0001_init_payroll.ts",
        diffStatOverride: { added: 12, removed: 914 },
      },
    ],
  },
  {
    id: "ht-act2-data-usage-rollup",
    filePathTemplate: "src/server/reports/{{fnName}}.ts",
    act: 2,
    tags: ["api", "schema"],
    cleanLines: [
      ctx("export async function {{fnName}}(month: string) {"),
      add("  const teams = await db.team.findMany();"),
      add("  const totals = await db.{{entity}}.groupBy({"),
      add('    by: ["teamId"],'),
      add("    where: { month },"),
      add("    _sum: { {{field}}: true },"),
      add("  });"),
      add(
        "  return teams.map((team) => ({ team, sums: totals.find((t) => t.teamId === team.id)?._sum }));",
      ),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 7,
        buggyText:
          "  return Promise.all(teams.map(async (team) => ({ team, sums: await sumFor(team.id, month) })));",
        tell: "One aggregate query per team. Marcus's hourly dashboard is now the hourly outage.",
      },
      {
        bugType: "null_check",
        lineIndex: 7,
        buggyText:
          "  return teams.map((team) => ({ team, sums: totals.find((t) => t.teamId === team.id)._sum }));",
        tell: "find() returns undefined for a team with zero usage. The laid-off teams crash it.",
      },
    ],
  },
  {
    id: "ht-act2-data-review-queue",
    filePathTemplate: "src/server/{{entityPlural}}/{{fnName}}.ts",
    act: 2,
    tags: ["api", "schema"],
    cleanLines: [
      ctx("export async function {{fnName}}(minScore: number) {"),
      add("  return db.{{entity}}.findMany({"),
      add("    where: { {{field}}: { gte: minScore } },"),
      add("    include: { claimant: true, policy: true },"),
      add('    orderBy: { {{field}}: "desc" },'),
      add("    take: REVIEW_QUEUE_SIZE,"),
      add("  });"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText: "    where: { {{field}}: { gt: minScore } },",
        tell: "gt instead of gte: a score of exactly the cutoff never reaches a human.",
      },
      {
        bugType: "n_plus_one",
        lineIndex: 3,
        buggyText: "    // claimant + policy are fetched per row in the table component",
        buggyKind: "add",
        tell: "Dropped the include. The queue now fetches claimant and policy per row: 2N + 1.",
      },
    ],
  },
  {
    id: "ht-act2-data-audit-table",
    filePathTemplate: "src/db/schema/{{entityPlural}}.ts",
    act: 2,
    tags: ["schema"],
    cleanLines: [
      add('import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";'),
      ctx(""),
      add('export const {{entityPlural}} = pgTable("{{entityPlural}}", {'),
      add('  id: text("id").primaryKey(),'),
      add('  {{field}}: text("{{field}}").notNull(),'),
      add('  evidence: jsonb("evidence").$type<AuditEvidence>().notNull(),'),
      add('  resolvedAt: timestamp("resolved_at"),'),
      add("});"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core-ai";',
        tell: "pg-core-ai is not a Drizzle entry point. It's a Teraflop entry point.",
      },
      {
        bugType: "type_escape",
        lineIndex: 5,
        buggyText: '  evidence: jsonb("evidence").$type<any>().notNull(),',
        tell: "$type<any>: the auditor's evidence column now accepts a JPEG of a cat.",
      },
    ],
  },
  {
    id: "ht-act2-data-payout-installments",
    filePathTemplate: "src/server/{{entityPlural}}/{{fnName}}.ts",
    act: 2,
    tags: ["api", "schema"],
    cleanLines: [
      ctx("export async function {{fnName}}(input: {{entityType}}Input) {"),
      add("  const shares = splitCents(input.totalCents, input.parts);"),
      add("  const installments = Array.from({ length: input.parts }, (_, i) => ({"),
      add("    dueAt: addBusinessDays(input.approvedAt, (i + 1) * input.intervalDays),"),
      add("    {{field}}: shares[i] ?? 0,"),
      add("  }));"),
      add("  return db.{{entity}}.createMany({ data: installments });"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText: "  const installments = Array.from({ length: input.parts + 1 }, (_, i) => ({",
        tell: "parts + 1 installments. Claimants get one bonus payout. They won't report it.",
      },
      {
        bugType: "null_check",
        lineIndex: 4,
        buggyText: "    {{field}}: shares[i],",
        tell: "shares[i] can be undefined. The last installment inserts NULL cents.",
      },
    ],
  },
  {
    id: "ht-act2-data-reassign-owner",
    filePathTemplate: "src/server/admin/reassign-ownership.ts",
    act: 2,
    tags: ["schema", "api"],
    cleanLines: [
      ctx("export async function reassignOwnership(fromTeam: string, toUserId: string) {"),
      add("  const owned = await db.{{entity}}.findMany({ where: { ownerTeam: fromTeam } });"),
      add("  const ids = owned.map((row) => row.id);"),
      add(
        "  await db.{{entity}}.updateMany({ where: { id: { in: ids } }, data: { ownerId: toUserId } });",
      ),
      add(
        '  await squawk.post("#eng", `${ids.length} {{entityPlural}} are yours now. Congrats?`);',
      ),
      add("  return ids.length;"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 3,
        buggyText:
          "  for (const id of ids) await db.{{entity}}.update({ where: { id }, data: { ownerId: toUserId } });",
        tell: "One UPDATE per row. Half the company's backlog, one round trip at a time.",
      },
      {
        bugType: "missing_await",
        lineIndex: 4,
        buggyText:
          '  squawk.post("#eng", `${ids.length} {{entityPlural}} are yours now. Congrats?`);',
        tell: "Not awaited. You inherit three teams' work and nobody tells you.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
