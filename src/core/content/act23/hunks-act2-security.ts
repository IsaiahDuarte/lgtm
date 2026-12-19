import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 2 secrets, SSO, key rotation, audit export, permissions, and PII hunk templates (The Audit). */
export const ACT2_SECURITY_HUNKS = [
  {
    id: "ht-act2-sec-secret-reader",
    filePathTemplate: "src/server/secrets/{{fnName}}.ts",
    act: 2,
    tags: ["config", "api"],
    cleanLines: [
      add('import { SecretsClient } from "@bluefin/vault-client";'),
      ctx(""),
      add("const vault = new SecretsClient({ role: env.VAULT_ROLE });"),
      ctx(""),
      ctx("export async function {{fnName}}(name: string) {"),
      add("  const secret = await vault.read(`claims-portal/${name}`);"),
      add("  if (!secret) throw new MissingSecretError(name);"),
      add("  return secret.value;"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { SecretsClient } from "@hashicorp/vault-autopilot";',
        tell: "@hashicorp/vault-autopilot is not a package. The vault is real, though.",
      },
      {
        bugType: "hardcoded_secret",
        lineIndex: 2,
        buggyText: 'const vault = new SecretsClient({ token: "hvs_demo_bluefin_8" });',
        tell: "The vault token, hardcoded, in the file that reads from the vault. Poetic.",
      },
      {
        bugType: "null_check",
        lineIndex: 6,
        buggyText: '  log.debug("read secret", name);',
        tell: "No missing-secret guard. secret.value throws a TypeError with no name in it.",
      },
    ],
  },
  {
    id: "ht-act2-sec-sso-callback",
    filePathTemplate: "src/server/auth/sso-callback.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx('app.get("/auth/callback", async (req, res) => {'),
      add("  const tokens = await oidc.exchange(String(req.query.code), req.session.pkce);"),
      add("  const profile = await oidc.verify(tokens.idToken, { audience: env.SSO_CLIENT_ID });"),
      add("  req.session.userId = profile.sub;"),
      add('  res.redirect("/{{entityPlural}}");'),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 2,
        buggyText: '  const profile = await oidc.verify(tokens.idToken, { secret: "hunter2" });',
        tell: "The SSO client secret is 'hunter2'. The auditor reads it out loud.",
      },
      {
        bugType: "missing_await",
        lineIndex: 2,
        buggyText:
          "  const profile = oidc.verify(tokens.idToken, { audience: env.SSO_CLIENT_ID });",
        tell: "profile is a Promise, profile.sub is undefined. Everyone logs in as 'undefined'.",
      },
    ],
  },
  {
    id: "ht-act2-sec-rotate-key",
    filePathTemplate: "src/server/secrets/{{fnName}}.ts",
    act: 2,
    tags: ["api", "config"],
    cleanLines: [
      ctx("export async function {{fnName}}(name: string) {"),
      add('  const next = randomBytes(32).toString("base64url");'),
      add("  await vault.write(`claims-portal/${name}`, next);"),
      add("  await db.{{entity}}.update({ where: { name }, data: { {{field}}: new Date() } });"),
      add("  await redeployServices({ reason: `rotated ${name}` });"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 4,
        buggyText: "  // redeploy is manual for now, ping #ops",
        tell: "Rotates the key, never redeploys. Prod keeps the old key until it's revoked.",
      },
      {
        bugType: "missing_await",
        lineIndex: 2,
        buggyText: "  vault.write(`claims-portal/${name}`, next);",
        tell: "Not awaited: services redeploy before the new key exists. Outage, rotated.",
      },
    ],
  },
  {
    id: "ht-act2-sec-audit-export",
    filePathTemplate: "src/server/audit/{{fnName}}.ts",
    act: 2,
    tags: ["api", "schema"],
    cleanLines: [
      ctx("export async function {{fnName}}(from: Date, to: Date) {"),
      add("  const findings = await db.{{entity}}.findMany({"),
      add("    where: { createdAt: { gte: from, lt: to } },"),
      add("    include: { owner: true, evidence: true },"),
      add("  });"),
      add("  return toCsv(findings.map(flattenFinding));"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 3,
        buggyText: "    // owner + evidence are loaded lazily inside flattenFinding",
        tell: "No include: flattenFinding fetches owner and evidence per row. 2N + 1 queries.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText: "    where: { createdAt: { gte: from, lte: to } },",
        tell: "lte on an exclusive end: findings at midnight show up in two quarterly reports.",
      },
    ],
  },
  {
    id: "ht-act2-sec-can-approve",
    filePathTemplate: "src/server/auth/can-approve.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx("export function canApprove(user: User, {{entity}}: {{entityType}}): boolean {"),
      add('  if (user.role === "admin") return true;'),
      add('  if (user.role !== "adjuster") return false;'),
      add("  return {{entity}}.amountCents < user.approvalLimitCents;"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 3,
        buggyText: "  return {{entity}}.amountCents <= user.approvalLimitCents;",
        tell: "<=: an adjuster can approve exactly their limit. The limit means 'under'.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 1,
        buggyText: '  if (user.role === "admin" || user.isAiAgent) return true;',
        tell: "Grants Teraflop admin approval, via src/server/auth/roles.ts (+455 −12).",
        filePathOverride: "src/server/auth/roles.ts",
        diffStatOverride: { added: 455, removed: 12 },
      },
    ],
  },
  {
    id: "ht-act2-sec-redact-for-model",
    filePathTemplate: "src/server/ai/redact.ts",
    act: 2,
    tags: ["api"],
    cleanLines: [
      ctx("export function redactForModel({{entity}}: {{entityType}}) {"),
      add("  return {"),
      add("    ...{{entity}},"),
      add("    ssn: undefined,"),
      add("    claimantEmail: maskEmail({{entity}}.claimantEmail),"),
      add('    notes: scrubPhoneNumbers({{entity}}.notes ?? ""),'),
      add("  };"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 0,
        buggyKind: "add",
        buggyText: "export function redactForModel({{entity}}: any) {",
        tell: "any: when the field is renamed SSN, nothing complains and it ships to Teraflop.",
      },
      {
        bugType: "null_check",
        lineIndex: 5,
        buggyText: "    notes: scrubPhoneNumbers({{entity}}.notes),",
        tell: "notes is nullable. Rows without notes crash the AI pipeline.",
      },
    ],
  },
  {
    id: "ht-act2-sec-api-key-auth",
    filePathTemplate: "src/server/middleware/require-api-key.ts",
    act: 2,
    tags: ["api", "config"],
    cleanLines: [
      ctx("export async function requireApiKey(req: Request, res: Response, next: NextFunction) {"),
      add('  const presented = req.header("x-api-key") ?? "";'),
      add("  const key = await db.apiKey.findUnique({ where: { hash: sha256(presented) } });"),
      add("  if (!key || key.revokedAt) return res.status(401).end();"),
      add("  req.partnerId = key.partnerId;"),
      add("  next();"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 3,
        buggyText: '  if (presented !== "bluefin_partner_demo_5") return res.status(401).end();',
        tell: "One shared partner key, in source. Rotating it takes a deploy and nine emails.",
      },
      {
        bugType: "null_check",
        lineIndex: 3,
        buggyText: "  if (key.revokedAt) return res.status(401).end();",
        tell: "Dropped !key. An unknown key is a 500 instead of a 401.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
