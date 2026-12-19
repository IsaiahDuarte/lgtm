import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 2 Teraflop prompt-wrapper, moderation, and model-output parsing hunk templates. */
export const ACT2_AI_HUNKS = [
  {
    id: "ht-act2-ai-prompt-wrapper",
    filePathTemplate: "src/server/ai/{{fnName}}.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      add('import { teraflop } from "@/lib/teraflop";'),
      ctx(""),
      ctx("export async function {{fnName}}({{entity}}: {{entityType}}) {"),
      add("  const completion = await teraflop.complete({"),
      add('    model: "teraflop-workstation",'),
      add("    system: SYSTEM_PROMPTS.{{entity}},"),
      add("    input: JSON.stringify({{entity}}),"),
      add("  });"),
      add("  return completion.text.trim();"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { teraflop } from "@teraflop/sdk-autopilot";',
        tell: "@teraflop/sdk-autopilot does not exist. Teraflop imported its own fan fiction.",
      },
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: "  const completion = teraflop.complete({",
        tell: "completion is a Promise. completion.text is undefined and .trim() throws.",
      },
      {
        bugType: "hardcoded_secret",
        lineIndex: 4,
        buggyText: '    apiKey: "bluefin_ai_demo_7", model: "teraflop-workstation",',
        tell: "The Teraflop API key, inline, in a file every contractor can read.",
      },
    ],
  },
  {
    id: "ht-act2-ai-client",
    filePathTemplate: "src/lib/teraflop.ts",
    act: 2,
    tags: ["config", "api"],
    cleanLines: [
      ctx("export const teraflop = createTeraflopClient({"),
      add("  apiKey: env.TERAFLOP_API_KEY,"),
      add('  baseUrl: "https://api.teraflop.dev/v1",'),
      add("  timeoutMs: 30_000,"),
      add("  maxRetries: 2,"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 1,
        buggyText: '  apiKey: "sk_live_demo_4a1c",',
        tell: "A live key in source. The Audit is in three weeks. Just saying.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 4,
        buggyText: "  maxRetries: 2, // also rewrote the payroll cron while I was here",
        tell: "An AI-client diff that actually lands in infra/cron/payroll.yaml (+291 −305).",
        filePathOverride: "infra/cron/payroll.yaml",
        diffStatOverride: { added: 291, removed: 305 },
      },
    ],
  },
  {
    id: "ht-act2-ai-parse-output",
    filePathTemplate: "src/server/ai/parse-{{entity}}-output.ts",
    act: 2,
    tags: ["api", "schema"],
    cleanLines: [
      ctx(
        "const Output = z.object({ {{field}}: z.string(), confidence: z.number().min(0).max(1) });",
      ),
      ctx(""),
      add("export function parse{{entityType}}Output(raw: string) {"),
      add("  const json: unknown = JSON.parse(stripCodeFences(raw));"),
      add("  const result = Output.safeParse(json);"),
      add("  if (!result.success) throw new ModelOutputError(raw, result.error);"),
      add("  return result.data;"),
      add("}"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 3,
        buggyText: "  const json: any = JSON.parse(raw);",
        tell: "json: any. Whatever the model hallucinated is now considered typed.",
      },
      {
        bugType: "null_check",
        lineIndex: 5,
        buggyText: '  if (!result.success) console.warn("model got creative", raw);',
        tell: "Logs the bad output and carries on. result.data is undefined on the next line.",
      },
    ],
  },
  {
    id: "ht-act2-ai-token-meter",
    filePathTemplate: "src/server/ai/{{fnName}}.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}(teamId: string, usage: CompletionUsage) {"),
      add("  const tokens = usage.inputTokens + usage.outputTokens;"),
      add("  await db.{{entity}}.create({ data: { teamId, {{field}}: tokens } });"),
      add("  const spent = await monthToDateTokens(teamId);"),
      add("  if (spent >= TEAM_BUDGET_TOKENS) await notifyFinance(teamId, spent);"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 2,
        buggyText: "  db.{{entity}}.create({ data: { teamId, {{field}}: tokens } });",
        tell: "Not awaited: the month-to-date total races the insert and never includes it.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 4,
        buggyText: "  if (spent > TEAM_BUDGET_TOKENS) await notifyFinance(teamId, spent);",
        tell: "> instead of >=: landing exactly on the budget never alerts finance.",
      },
    ],
  },
  {
    id: "ht-act2-ai-batch-decide",
    filePathTemplate: "src/server/ai/{{fnName}}.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}(ids: string[]) {"),
      add(
        "  const {{entityPlural}} = await db.{{entity}}.findMany({ where: { id: { in: ids } } });",
      ),
      add("  const decisions = await teraflop.batch({{entityPlural}}.map(toDecisionPrompt));"),
      add("  return db.$transaction(decisions.map((d) => saveDecision(d.id, d.label)));"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 1,
        buggyText:
          "  const {{entityPlural}} = await Promise.all(ids.map((id) => db.{{entity}}.findUnique({ where: { id } })));",
        tell: "One query per id inside map. Fine at 10 rows, an outage at 10,000.",
      },
      {
        bugType: "n_plus_one",
        lineIndex: 2,
        buggyText:
          "  const decisions = await Promise.all({{entityPlural}}.map((c) => teraflop.complete(toDecisionPrompt(c))));",
        tell: "One model call per row instead of one batch. 4,000 round trips, one invoice.",
      },
    ],
  },
  {
    id: "ht-act2-ai-guardrail",
    filePathTemplate: "src/server/ai/{{fnName}}.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}(input: string) {"),
      add("  const moderation = await teraflop.moderate(input);"),
      add("  if (moderation.flagged) return { blocked: true, reason: moderation.category };"),
      add("  const reply = await teraflop.complete({ system: CHATBOT_RULES, input });"),
      add("  return { blocked: false, text: withDisclaimer(reply.text) };"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 1,
        buggyText: "  const moderation = { flagged: false, category: null }; // real check later",
        tell: "Moderation is hardcoded to 'fine'. The chatbot will promise anyone a free car.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 4,
        buggyText: "  return { blocked: false, text: reply.text }; // + refactored the ledger",
        tell: "Dropped the legal disclaimer and edited src/finance/ledger.ts (+640 −602).",
        filePathOverride: "src/finance/ledger.ts",
        diffStatOverride: { added: 640, removed: 602 },
      },
    ],
  },
  {
    id: "ht-act2-ai-system-prompt",
    filePathTemplate: "src/server/ai/prompts/{{entity}}.ts",
    act: 2,
    tags: ["config", "api"],
    cleanLines: [
      add("export const {{entity}}SystemPrompt = ["),
      add('  "You are Bluefin Assist, a claims helper for licensed adjusters.",'),
      add('  "Never promise payment, coverage, or timelines.",'),
      add('  "Answer only from the provided {{entity}} JSON.",'),
      add('  "If unsure, say so and suggest contacting an adjuster.",'),
      add('].join("\\n");'),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 2,
        buggyText: '  "TODO: implement the actual rules before launch.",',
        tell: "The no-promises rule is a TODO. The chatbot will happily approve claims.",
      },
      {
        bugType: "hardcoded_secret",
        lineIndex: 4,
        buggyText: '  "If unsure, escalate with admin token bluefin_admin_demo_3.",',
        tell: "An admin token inside the system prompt. Users can ask the bot to repeat it.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
