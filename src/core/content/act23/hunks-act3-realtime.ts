import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 3 WebSocket presence, SSE, web-push, sensor ingest, and Teraflop Mainframe streaming hunk templates. */
export const ACT3_REALTIME_HUNKS = [
  {
    id: "ht-act3-rt-presence",
    filePathTemplate: "src/server/realtime/presence.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      ctx('wss.on("connection", (socket, req) => {'),
      add("  const userId = sessionFromCookie(req.headers.cookie);"),
      add('  if (!userId) return socket.close(4401, "unauthorized");'),
      add("  presence.add(userId);"),
      add('  socket.on("close", () => presence.delete(userId));'),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "null_check",
        lineIndex: 2,
        buggyText: '  log.debug("ws connect", userId);',
        tell: "Anonymous sockets count as live users. The graph includes 4,000 'undefined's.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 4,
        buggyText: '  socket.on("close", () => presence.delete(userId)); // + auth cookie refactor',
        tell: "A presence tweak whose diff header says src/server/auth/cookies.ts (+199 −176).",
        filePathOverride: "src/server/auth/cookies.ts",
        diffStatOverride: { added: 199, removed: 176 },
      },
    ],
  },
  {
    id: "ht-act3-rt-live-count-sse",
    filePathTemplate: "src/server/routes/live.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      ctx('app.get("{{route}}", (req, res) => {'),
      add(
        '  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });',
      ),
      add("  const timer = setInterval(() => res.write(`data: ${presence.size}\\n\\n`), 2_000);"),
      add('  req.on("close", () => clearInterval(timer));'),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 2,
        buggyText: "  const timer = setInterval(() => res.write(`data: 1337\\n\\n`), 2_000);",
        tell: "Live users is hardcoded to 1337. Investors loved the screenshot.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText:
          "  const timer = setInterval(() => res.write(`data: ${presence.size - 1}\\n\\n`), 2_000);",
        tell: "Subtracts 'you'. The 10,000-users moment shows 9,999. Priya notices.",
      },
    ],
  },
  {
    id: "ht-act3-rt-push-send",
    filePathTemplate: "src/server/push/{{fnName}}.ts",
    act: 3,
    tags: ["api", "config"],
    cleanLines: [
      ctx("export async function {{fnName}}(reminder: DueReminder) {"),
      add("  webpush.setVapidDetails(VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);"),
      add(
        "  const subs = await db.pushSubscription.findMany({ where: { userId: reminder.userId } });",
      ),
      add("  const payload = JSON.stringify({ title: `${reminder.nickname} is thirsty` });"),
      add("  await Promise.allSettled(subs.map((sub) => webpush.sendNotification(sub, payload)));"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 1,
        buggyText:
          '  webpush.setVapidDetails(VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, "sprout_vapid_demo_2");',
        tell: "The VAPID private key, inline. Anyone can now push 'your monstera is thirsty'.",
      },
      {
        bugType: "missing_await",
        lineIndex: 4,
        buggyText:
          "  Promise.allSettled(subs.map((sub) => webpush.sendNotification(sub, payload)));",
        tell: "The function returns before pushes go out. 'Your fern is thirsty' arrives never.",
      },
    ],
  },
  {
    id: "ht-act3-rt-due-reminders",
    filePathTemplate: "src/jobs/send-due-reminders.ts",
    act: 3,
    tags: ["api", "config"],
    cleanLines: [
      ctx("export async function sendDueReminders(now: Date) {"),
      add("  const due = await db.{{entity}}.findMany({"),
      add("    where: { sendAt: { lte: now }, sentAt: null },"),
      add("    include: { plant: true, user: { include: { pushSubscriptions: true } } },"),
      add("    take: 500,"),
      add("  });"),
      add("  await Promise.allSettled(due.map(deliverReminder));"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 3,
        buggyText: "    // plant + subscriptions are loaded per reminder in deliverReminder",
        tell: "500 reminders, 1,001 queries, every minute. On Launch Day the database wilts.",
      },
      {
        bugType: "missing_await",
        lineIndex: 6,
        buggyText: "  Promise.allSettled(due.map(deliverReminder));",
        tell: "Not awaited: the cron exits mid-batch. Half the ferns are notified.",
      },
    ],
  },
  {
    id: "ht-act3-rt-broadcast",
    filePathTemplate: "src/server/realtime/broadcast.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      ctx("export function broadcast{{entityType}}(event: FeedEvent) {"),
      add("  const frame = JSON.stringify(event);"),
      add("  for (const client of wss.clients) {"),
      add("    if (client.readyState === WebSocket.OPEN) client.send(frame);"),
      add("  }"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 3,
        buggyText:
          "    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(event));",
        tell: "Re-serializes per socket. 15,000 clients, 15,000 stringify calls per like.",
      },
      {
        bugType: "type_escape",
        lineIndex: 0,
        buggyKind: "add",
        buggyText: "export function broadcast{{entityType}}(event: any) {",
        tell: "event: any. Someone broadcasts the whole user row, email included.",
      },
    ],
  },
  {
    id: "ht-act3-rt-sensor-ingest",
    filePathTemplate: "src/server/routes/sensors.ts",
    act: 3,
    tags: ["api", "schema"],
    cleanLines: [
      ctx('app.post("{{route}}", requireDevice, async (req, res) => {'),
      add("  const { readings } = SensorBatch.parse(req.body);"),
      add(
        "  await db.{{entity}}.createMany({ data: readings.map((r) => ({ ...r, deviceId: req.device.id })) });",
      ),
      add("  const latest = readings.at(-1);"),
      add("  if (latest) await updateMoisture(req.device.plantId, latest.{{field}});"),
      add("  res.status(204).end();"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 2,
        buggyText:
          "  for (const r of readings) await db.{{entity}}.create({ data: { ...r, deviceId: req.device.id } });",
        tell: "One INSERT per reading. 3,000 sensors every 30 s: a denial-of-service, by ferns.",
      },
      {
        bugType: "null_check",
        lineIndex: 4,
        buggyText: "  await updateMoisture(req.device.plantId, latest.{{field}});",
        tell: "An empty batch (the sensor heartbeat) crashes the endpoint every 30 s.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 3,
        buggyText: "  const latest = readings[readings.length];",
        tell: "Always undefined: moisture never updates. Every plant looks perfectly watered.",
      },
    ],
  },
  {
    id: "ht-act3-rt-quill-thinking",
    filePathTemplate: "src/server/ai/{{fnName}}.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      add('import { teraflop } from "@teraflop/sdk";'),
      ctx(""),
      ctx("export async function* {{fnName}}(prompt: string) {"),
      add('  const stream = await teraflop.stream({ model: "teraflop-mainframe", prompt });'),
      add("  for await (const chunk of stream) {"),
      add('    if (chunk.type === "thinking") continue;'),
      add("    yield chunk.text;"),
      add("  }"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { teraflop } from "@teraflop/telepathy";',
        tell: "@teraflop/telepathy is not a package. Mainframe thought about it for 40 s, though.",
      },
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: '  const stream = teraflop.stream({ model: "teraflop-mainframe", prompt });',
        tell: "stream is a Promise. for await throws 'not async iterable' on the first tap.",
      },
      {
        bugType: "type_escape",
        lineIndex: 4,
        buggyText: "  for await (const chunk of stream as any) {",
        tell: "stream as any. chunk.txt typos compile, and users get 'undefined' in the chat.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
