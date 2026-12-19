import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 2 API route handler hunk templates (AI endpoints, webhooks, on-call mitigation). */
export const ACT2_API_HUNKS = [
  {
    id: "ht-act2-api-summary-route",
    filePathTemplate: "src/server/routes/{{entityPlural}}-ai.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx('app.post("{{route}}", requireAuth, async (req, res) => {'),
      add("  const {{entity}} = await db.{{entity}}.findUnique({ where: { id: req.params.id } });"),
      add("  if (!{{entity}}) return res.status(404).end();"),
      add("  const {{field}} = await {{fnName}}({{entity}});"),
      add("  await db.{{entity}}.update({ where: { id: {{entity}}.id }, data: { {{field}} } });"),
      add("  res.json({ {{field}} });"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "null_check",
        lineIndex: 2,
        buggyText: '  log.info("summarizing", req.params.id);',
        tell: "The 404 guard became a log line. An unknown id crashes the handler instead.",
      },
      {
        bugType: "missing_await",
        lineIndex: 4,
        buggyText: "  db.{{entity}}.update({ where: { id: {{entity}}.id }, data: { {{field}} } });",
        tell: "Responds before the save lands. Refresh the page and the AI output is gone.",
      },
    ],
  },
  {
    id: "ht-act2-api-ai-rate-limit",
    filePathTemplate: "src/server/routes/{{entityPlural}}-ai.ts",
    act: 2,
    tags: ["api", "config"],
    cleanLines: [
      add('import { rateLimit } from "@/server/middleware/rate-limit";'),
      ctx(""),
      add(
        "const aiLimiter = rateLimit({ windowMs: 60_000, max: 20, keyBy: (req) => req.user.id });",
      ),
      ctx(""),
      ctx('app.post("{{route}}", requireAuth, aiLimiter, async (req, res) => {'),
      add("  res.json(await {{fnName}}({{entityType}}Input.parse(req.body)));"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { rateLimit } from "express-ratelimit-ai";',
        tell: "express-ratelimit-ai is not on npm. It's an AI-First Initiative of one.",
      },
      {
        bugType: "type_escape",
        lineIndex: 5,
        buggyText: "  res.json(await {{fnName}}(req.body as any));",
        tell: "req.body as any: the model input is now whatever the internet sends.",
      },
    ],
  },
  {
    id: "ht-act2-api-parallax-webhook",
    filePathTemplate: "src/server/routes/webhooks.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx('app.post("/webhooks/teraflop", rawJson, async (req, res) => {'),
      add('  const signature = req.header("x-teraflop-signature") ?? "";'),
      add("  if (!verifySignature(req.body, signature, env.TERAFLOP_WEBHOOK_SECRET)) {"),
      add("    return res.status(401).end();"),
      add("  }"),
      add('  await jobs.enqueue("{{entity}}.completed", JSON.parse(req.body.toString()));'),
      add("  res.status(202).end();"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 2,
        buggyText: '  if (!verifySignature(req.body, signature, "whsec_demo_bluefin_1")) {',
        tell: "The webhook signing secret is a string literal. Forging webhooks is now a hobby.",
      },
      {
        bugType: "missing_await",
        lineIndex: 5,
        buggyText: '  jobs.enqueue("{{entity}}.completed", JSON.parse(req.body.toString()));',
        tell: "enqueue isn't awaited. One Redis blip and completions vanish with a 202.",
      },
    ],
  },
  {
    id: "ht-act2-api-batch-approve",
    filePathTemplate: "src/server/{{entityPlural}}/{{fnName}}.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx('app.post("{{route}}", requireRole("adjuster"), async (req, res) => {'),
      add("  const { ids } = BatchInput.parse(req.body);"),
      add(
        "  const small = await db.{{entity}}.findMany({ where: { id: { in: ids }, amountCents: { lt: 50_000 } } });",
      ),
      add("  await db.{{entity}}.updateMany({"),
      add("    where: { id: { in: small.map((row) => row.id) } },"),
      add('    data: { status: "approved", {{field}}: "auto" },'),
      add("  });"),
      add("  res.json({ approved: small.length, skipped: ids.length - small.length });"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText:
          "  const small = await db.{{entity}}.findMany({ where: { id: { in: ids }, amountCents: { lte: 50_000 } } });",
        tell: "lte: exactly $500.00 gets auto-approved. The policy says under $500.",
      },
      {
        bugType: "type_escape",
        lineIndex: 1,
        buggyText: "  const { ids } = req.body as any;",
        tell: "No parse, just as any. ids: 'all' approves… something.",
      },
    ],
  },
  {
    id: "ht-act2-api-page-on-call",
    filePathTemplate: "src/server/alerts/{{fnName}}.ts",
    act: 2,
    tags: ["api", "config"],
    cleanLines: [
      ctx("export async function {{fnName}}(rule: {{entityType}}, value: number) {"),
      add("  if (value <= rule.{{field}}) return;"),
      add("  const onCall = await schedule.currentOnCall(rule.serviceId);"),
      add("  if (!onCall) return escalateToManager(rule);"),
      add("  await pagerbell.page(onCall.userId, {"),
      add("    title: `[FIRING] ${rule.name}: ${value} > ${rule.{{field}}}`,"),
      add('    severity: rule.severity ?? "sev3",'),
      add("  });"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "null_check",
        lineIndex: 3,
        buggyText: '  console.log("paging on-call for", rule.name);',
        tell: "The 'nobody is on call' guard is gone. onCall.userId throws at 3 am, naturally.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 1,
        buggyText: "  if (value < rule.{{field}}) return;",
        tell: "< instead of <=: it pages at exactly the threshold. The title reads '5 > 5'.",
      },
      {
        bugType: "missing_await",
        lineIndex: 4,
        buggyText: "  pagerbell.page(onCall.userId, {",
        tell: "The page is fire-and-forget. It fails silently. You sleep. Prod doesn't.",
      },
    ],
  },
  {
    id: "ht-act2-api-runbook-step",
    filePathTemplate: "src/server/runbooks/{{fnName}}.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}(slug: string, stepIndex: number) {"),
      add("  const runbook = await db.{{entity}}.findUnique({ where: { slug } });"),
      add("  const step = runbook?.{{field}}.at(stepIndex);"),
      add('  if (!step) throw new NotFoundError("RunbookStep", `${slug}#${stepIndex}`);'),
      add('  await audit.record("runbook.step", { slug, stepIndex, actor: currentUser() });'),
      add("  return executeStep(step);"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "null_check",
        lineIndex: 2,
        buggyText: "  const step = runbook.{{field}}.at(stepIndex);",
        tell: "runbook can be null. An unknown slug crashes the runbook bot. At 3 am.",
      },
      {
        bugType: "stub",
        lineIndex: 5,
        buggyText: "  return { ok: true }; // pretend it worked for now",
        tell: "Every runbook step 'succeeds' without running. Very calming. Very wrong.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 4,
        buggyText: '  await audit.record("runbook.step", { slug }); // + rewrote SSO callback',
        tell: "A runbook diff whose header says src/server/auth/sso-callback.ts (+377 −351).",
        filePathOverride: "src/server/auth/sso-callback.ts",
        diffStatOverride: { added: 377, removed: 351 },
      },
    ],
  },
  {
    id: "ht-act2-api-mitigate-route",
    filePathTemplate: "src/server/routes/{{entityPlural}}.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx('app.post("{{route}}/mitigate", requireOnCall, async (req, res) => {'),
      add("  const action = MitigationAction.parse(req.body.action);"),
      add("  const {{entity}} = await {{fnName}}(req.params.id, action);"),
      add('  await squawk.post("#incidents", `mitigated via ${action}`);'),
      add("  res.json({{entity}});"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 1,
        buggyText: "  const action = req.body.action as MitigationAction;",
        tell: 'A cast instead of a parse: action: "rm -rf" type-checks just fine.',
      },
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: '  squawk.post("#incidents", `mitigated via ${action}`);',
        tell: "#incidents never hears it's mitigated. Twelve people keep debugging.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
