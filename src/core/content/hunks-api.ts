import { add, ctx } from "./hunks-lines";
import type { HunkTemplateDef } from "./schemas";

/** Act 1 API route handler and service-function hunk templates. */
export const ACT1_API_HUNKS = [
  {
    id: "ht-act1-api-approve",
    filePathTemplate: "src/server/{{entityPlural}}/{{fnName}}.ts",
    act: 1,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}(id: string) {"),
      add("  const {{entity}} = await db.{{entity}}.findUnique({ where: { id } });"),
      add('  if (!{{entity}}) throw new NotFoundError("{{entityType}}", id);'),
      add("  if ({{entity}}.amountCents > AUTO_APPROVE_LIMIT) return flagForReview({{entity}});"),
      add("  await sendApprovalEmail({{entity}}.claimantId);"),
      add('  return db.{{entity}}.update({ where: { id }, data: { status: "approved" } });'),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "null_check",
        lineIndex: 2,
        buggyText: '  console.log("approving", id);',
        tell: "The null guard became a console.log. findUnique can return null.",
      },
      {
        bugType: "missing_await",
        lineIndex: 4,
        buggyText: "  sendApprovalEmail({{entity}}.claimantId);",
        tell: "sendApprovalEmail is async. Nobody is waiting for it.",
      },
    ],
  },
  {
    id: "ht-act1-api-create-route",
    filePathTemplate: "src/server/routes/{{entityPlural}}.ts",
    act: 1,
    tags: ["api"],
    cleanLines: [
      ctx('app.post("{{route}}", requireAuth, async (req, res) => {'),
      add("  const input = {{entityType}}Input.parse(req.body);"),
      add("  const created = await {{fnName}}(req.user.id, input);"),
      add('  await audit.record("{{entity}}.created", { id: created.id, actor: req.user.id });'),
      add("  res.status(201).json(created);"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 1,
        buggyText: "  const input = req.body as unknown as {{entityType}}Input;",
        tell: "as unknown as: the request body skips validation entirely.",
      },
      {
        bugType: "stub",
        lineIndex: 2,
        buggyText: '  return res.status(501).json({ error: "not implemented yet" });',
        tell: "Returns 501 for every request. The ticket says Done.",
      },
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: '  audit.record("{{entity}}.created", { id: created.id, actor: req.user.id });',
        tell: "Audit write not awaited. Compliance will love this.",
      },
    ],
  },
  {
    id: "ht-act1-api-paginate",
    filePathTemplate: "src/server/{{entityPlural}}/{{fnName}}.ts",
    act: 1,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}(page: number, pageSize = 50) {"),
      add("  return db.{{entity}}.findMany({"),
      add("    skip: (page - 1) * pageSize,"),
      add("    take: pageSize,"),
      add('    orderBy: { {{field}}: "desc" },'),
      add("  });"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText: "    skip: page * pageSize,",
        tell: "Pages are 1-based. skip: page * pageSize drops page 1.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 3,
        buggyText: "    take: pageSize + 1,",
        tell: "take: pageSize + 1 puts one row on two pages.",
      },
    ],
  },
  {
    id: "ht-act1-api-with-adjusters",
    filePathTemplate: "src/server/{{entityPlural}}/with-adjusters.ts",
    act: 1,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}WithAdjusters(ids: string[]) {"),
      add("  const rows = await db.{{entity}}.findMany({ where: { id: { in: ids } } });"),
      add("  const adjusterIds = [...new Set(rows.map((row) => row.adjusterId))];"),
      add("  const adjusters = await db.user.findMany({ where: { id: { in: adjusterIds } } });"),
      add("  const byId = new Map(adjusters.map((user) => [user.id, user]));"),
      add("  return rows.map((row) => ({ ...row, adjuster: byId.get(row.adjusterId) }));"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 1,
        buggyText:
          "  const rows = await Promise.all(ids.map((id) => db.{{entity}}.findUnique({ where: { id } })));",
        tell: "One findUnique per id inside .map. Fine at 10 rows, an outage at 10,000.",
      },
    ],
  },
  {
    id: "ht-act1-api-send-receipt",
    filePathTemplate: "src/server/email/{{fnName}}.ts",
    act: 1,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}({{entity}}: {{entityType}}) {"),
      add("  const mailer = createMailer({ apiKey: env.MAILER_API_KEY });"),
      add("  const html = renderReceipt({ {{entity}}, portalUrl: env.PORTAL_URL });"),
      add("  await mailer.send({"),
      add("    to: {{entity}}.claimantEmail,"),
      add('    subject: "Bluefin received your claim",'),
      add("    html,"),
      add("  });"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 1,
        buggyText: '  const mailer = createMailer({ apiKey: "sk_live_demo_9f2a" });',
        tell: "Live mailer key pasted inline. It's in git history forever now.",
      },
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: "  mailer.send({",
        tell: "mailer.send is not awaited. The receipt may never leave.",
      },
    ],
  },
  {
    id: "ht-act1-api-sso-callback",
    filePathTemplate: "src/server/auth/sso-callback.ts",
    act: 1,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}(req: Request) {"),
      add('  const code = new URL(req.url).searchParams.get("code");'),
      add('  if (!code) return redirect("/login?error=missing_code");'),
      add("  const tokens = await sso.exchange(code, { clientSecret: env.SSO_CLIENT_SECRET });"),
      add("  const {{entity}} = await createSession(tokens.idToken);"),
      add('  return redirect("/claims", { headers: { "Set-Cookie": serialize({{entity}}) } });'),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 3,
        buggyText:
          '  const tokens = await sso.exchange(code, { clientSecret: "bluefin_dev_key_42" });',
        tell: "SSO client secret hardcoded. Works on my machine, and on everyone's.",
      },
      {
        bugType: "missing_await",
        lineIndex: 4,
        buggyText: "  const {{entity}} = createSession(tokens.idToken);",
        tell: "createSession not awaited. The cookie is now a serialized Promise.",
      },
      {
        bugType: "null_check",
        lineIndex: 2,
        buggyText: "  // the code param is always there, it's fine",
        tell: "Guard deleted. A missing ?code= now crashes the login page.",
      },
    ],
  },
  {
    id: "ht-act1-api-assert-role",
    filePathTemplate: "src/server/auth/permissions.ts",
    act: 1,
    tags: ["api"],
    cleanLines: [
      ctx("export function {{fnName}}(user: SessionUser, headers: Headers) {"),
      add('  if (env.NODE_ENV === "test" && headers.has("x-test-user")) return;'),
      add("  const role = ROLES[user.roleId];"),
      add('  if (!role?.permissions.includes("claims:approve")) {'),
      add('    throw new ForbiddenError("Approving claims requires the adjuster role");'),
      add("  }"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 1,
        buggyText: '  if (headers.get("x-admin-password") === "hunter2") return;',
        tell: "Backdoor password in source. hunter2 now approves anything.",
      },
      {
        bugType: "null_check",
        lineIndex: 3,
        buggyText: '  if (!role.permissions.includes("claims:approve")) {',
        tell: "Unknown roleId means role is undefined. TypeError, not 403.",
      },
    ],
  },
  {
    id: "ht-act1-api-bulk-approve",
    filePathTemplate: "src/server/{{entityPlural}}/{{fnName}}.ts",
    act: 1,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}(ids: string[], actorId: string) {"),
      add("  const batch = ids.slice(0, MAX_BULK);"),
      add("  const result = await db.{{entity}}.updateMany({"),
      add('    where: { id: { in: batch }, status: "pending" },'),
      add('    data: { status: "approved", approvedBy: actorId },'),
      add("  });"),
      add('  await audit.recordMany(batch.map((id) => ({ id, action: "approve", actorId })));'),
      add("  return result.count;"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 1,
        buggyText: "  const batch = ids.slice(0, MAX_BULK + 1);",
        tell: "MAX_BULK + 1. The cap is a suggestion now.",
      },
      {
        bugType: "n_plus_one",
        lineIndex: 6,
        buggyText:
          '  for (const id of batch) await audit.record({ id, action: "approve", actorId });',
        tell: "One audit insert per claim, in a loop. Bulk approve, single file.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
