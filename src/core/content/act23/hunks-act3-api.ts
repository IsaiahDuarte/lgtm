import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 3 Sprout API route and service hunk templates (watering, species ID, feed, billing). */
export const ACT3_API_HUNKS = [
  {
    id: "ht-act3-api-water-route",
    filePathTemplate: "src/server/routes/{{entityPlural}}.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      ctx('app.post("{{route}}", requireUser, async (req, res) => {'),
      add("  const where = { id: req.params.id, ownerId: req.user.id };"),
      add("  const {{entity}} = await db.{{entity}}.findFirst({ where });"),
      add("  if (!{{entity}}) return res.status(404).end();"),
      add("  const updated = await {{fnName}}({{entity}}, clock.now());"),
      add("  res.json(updated);"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "null_check",
        lineIndex: 3,
        buggyText: '  log.info("watering", req.params.id);',
        tell: "The 404 guard became a log line. Someone else's plant id crashes the API.",
      },
      {
        bugType: "missing_await",
        lineIndex: 4,
        buggyText: "  const updated = {{fnName}}({{entity}}, clock.now());",
        tell: "Responds with {} before the write. The Water button 'works', then forgets.",
      },
    ],
  },
  {
    id: "ht-act3-api-next-watering",
    filePathTemplate: "src/server/{{entityPlural}}/{{fnName}}.ts",
    act: 3,
    tags: ["api", "schema"],
    cleanLines: [
      ctx("export function {{fnName}}({{entity}}: {{entityType}}, now: Date): Date {"),
      add("  const base = {{entity}}.lastWatered ?? now;"),
      add("  const interval = SPECIES_INTERVALS[{{entity}}.speciesId] ?? DEFAULT_INTERVAL_DAYS;"),
      add("  const adjusted = interval * seasonFactor(now, {{entity}}.hemisphere);"),
      add("  return addDays(base, Math.round(adjusted));"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "null_check",
        lineIndex: 1,
        buggyText: "  const base = {{entity}}.lastWatered;",
        tell: "lastWatered is null for new plants. addDays(null) schedules reminders for 1970.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 4,
        buggyText: "  return addDays(base, Math.round(adjusted) + 1);",
        tell: "One extra day per cycle. Six cycles later, the fern is a cautionary tale.",
      },
    ],
  },
  {
    id: "ht-act3-api-identify-species",
    filePathTemplate: "src/server/routes/identify.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      ctx('app.post("{{route}}", requireUser, upload.single("photo"), async (req, res) => {'),
      add(
        '  const result = await teraflop.vision({ model: "teraflop-mainframe", image: req.file.buffer });',
      ),
      add("  const match = SpeciesMatch.parse(result.json);"),
      add(
        "  if (match.confidence < 0.6) return res.json({ {{field}}: null, guesses: match.alternatives });",
      ),
      add("  res.json({ {{field}}: match.species });"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 1,
        buggyText: '  const result = { json: { species: "TODO: identify", confidence: 1 } };',
        tell: "Every photo is identified as 'TODO: identify', with 100 % confidence.",
      },
      {
        bugType: "type_escape",
        lineIndex: 2,
        buggyText: "  const match = result.json as SpeciesMatch;",
        tell: "A cast instead of a parse. When Teraflop answers 'a cat', it ships as a species.",
      },
      {
        bugType: "hardcoded_secret",
        lineIndex: 1,
        buggyText:
          '  const result = await teraflop.vision({ apiKey: "sprout_dev_key_99", image: req.file.buffer });',
        tell: "The Teraflop key, inline. Theo will copy-paste it into three more files by Friday.",
      },
    ],
  },
  {
    id: "ht-act3-api-signup",
    filePathTemplate: "src/server/routes/signup.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      ctx('app.post("{{route}}", signupLimiter, async (req, res) => {'),
      add("  const input = SignupInput.parse(req.body);"),
      add("  const {{entity}} = await {{fnName}}(input);"),
      add("  await sendWelcomeEmail({{entity}}.email);"),
      add("  res.status(201).json({ id: {{entity}}.id });"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: "  sendWelcomeEmail({{entity}}.email);",
        tell: "Unawaited email: on Launch Day, 9,000 rejections go unhandled and the process exits.",
      },
      {
        bugType: "type_escape",
        lineIndex: 1,
        buggyText: "  const input = req.body as SignupInput;",
        tell: "No validation. 'email': 42 creates an account. So do 12,000 bots.",
      },
    ],
  },
  {
    id: "ht-act3-api-feed",
    filePathTemplate: "src/server/{{entityPlural}}/{{fnName}}.ts",
    act: 3,
    tags: ["api", "schema"],
    cleanLines: [
      ctx("export async function {{fnName}}(cursor?: string) {"),
      add("  const posts = await db.{{entity}}.findMany({"),
      add("    take: FEED_PAGE + 1,"),
      add("    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),"),
      add('    orderBy: { createdAt: "desc" },'),
      add("    include: { author: true, plant: { include: { species: true } } },"),
      add("  });"),
      add("  return { items: posts.slice(0, FEED_PAGE), nextCursor: posts[FEED_PAGE]?.id };"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 3,
        buggyText: "    ...(cursor ? { cursor: { id: cursor } } : {}),",
        tell: "Dropped skip: 1. Every page starts with the last post of the previous one.",
      },
      {
        bugType: "n_plus_one",
        lineIndex: 5,
        buggyText: "    // author + plant are fetched per post inside PlantPostCard",
        tell: "No include: each post card fetches author and plant. 2N + 1 queries per scroll.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 7,
        buggyText:
          "  return { items: posts.slice(0, FEED_PAGE + 1), nextCursor: posts[FEED_PAGE]?.id };",
        tell: "Returns the peek row too. It appears twice: here and at the top of the next page.",
      },
    ],
  },
  {
    id: "ht-act3-api-checkout",
    filePathTemplate: "src/server/billing/{{fnName}}.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      ctx("export async function {{fnName}}(userId: string, plan: Plan) {"),
      add("  const customer = await billing.customers.ensure({ userId });"),
      add("  const session = await billing.checkout.create({"),
      add("    customer: customer.id,"),
      add("    price: PRICES[plan],"),
      add("    successUrl: `${env.APP_URL}/plus/welcome`,"),
      add("  });"),
      add("  return { url: session.url };"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 4,
        buggyText: '    price: PRICES[plan], apiKey: "sk_live_demo_5b2e",',
        tell: "A live billing key passed inline. It's now in git history, permanently.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 5,
        buggyText: "    successUrl: `${env.APP_URL}/plus/welcome`, // + rewrote pricing copy",
        tell: "A checkout diff whose header says src/marketing/pricing.mdx (+77 −63).",
        filePathOverride: "src/marketing/pricing.mdx",
        diffStatOverride: { added: 77, removed: 63 },
      },
    ],
  },
  {
    id: "ht-act3-api-billing-webhook",
    filePathTemplate: "src/server/routes/billing-webhook.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      ctx('app.post("/webhooks/billing", rawBody, async (req, res) => {'),
      add('  const event = billing.webhooks.verify(req.body, req.header("billing-signature"));'),
      add('  if (event.type === "subscription.activated") {'),
      add(
        "    await db.{{entity}}.upsert({ where: { userId: event.userId }, ...toUpsert(event) });",
      ),
      add("  }"),
      add("  res.status(200).end();"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 3,
        buggyText: '    log.info("subscription activated", event.userId);',
        tell: "Logs the payment, never grants Sprout+. Paying users get the free tier and a feeling.",
      },
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText:
          "    db.{{entity}}.upsert({ where: { userId: event.userId }, ...toUpsert(event) });",
        tell: "200s before the upsert lands. A DB blip means paid, no Sprout+, no retry.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
