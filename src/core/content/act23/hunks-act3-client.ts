import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 3 client-side hook, offline-sync, service-worker, push, and analytics hunk templates. */
export const ACT3_CLIENT_HUNKS = [
  {
    id: "ht-act3-client-use-list",
    filePathTemplate: "src/hooks/use-{{entityPlural}}.ts",
    act: 3,
    tags: ["ui", "api"],
    cleanLines: [
      add('import { useQuery } from "@tanstack/react-query";'),
      ctx(""),
      add("export function use{{entityType}}List() {"),
      add("  return useQuery({"),
      add('    queryKey: ["{{entityPlural}}"],'),
      add('    queryFn: () => api.get("{{route}}").json<{{entityType}}[]>(),'),
      add("    refetchInterval: 60_000,"),
      add("  });"),
      add("}"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { useQuery } from "@tanstack/react-query/swarm";',
        tell: "There is no react-query/swarm entry point. Teraflop Megacluster assumed there would be.",
      },
      {
        bugType: "type_escape",
        lineIndex: 5,
        buggyText: '    queryFn: () => api.get("{{route}}").json<any>(),',
        tell: "json<any>: when the API renames a field, the UI finds out in production.",
      },
    ],
  },
  {
    id: "ht-act3-client-flush-sync",
    filePathTemplate: "src/offline/{{fnName}}.ts",
    act: 3,
    tags: ["ui", "config"],
    cleanLines: [
      ctx("export async function {{fnName}}() {"),
      add('  const pending = await idb.getAll("sync-queue");'),
      add("  if (pending.length === 0) return;"),
      add('  await api.post("{{route}}", { json: { ops: pending } });'),
      add('  await idb.clear("sync-queue");'),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "n_plus_one",
        lineIndex: 3,
        buggyText: '  for (const op of pending) await api.post("{{route}}", { json: op });',
        tell: "One request per queued op. A week in the greenhouse is 400 requests on reconnect.",
      },
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: '  api.post("{{route}}", { json: { ops: pending } });',
        tell: "Clears the queue before the upload lands. Offline waterings vanish.",
      },
    ],
  },
  {
    id: "ht-act3-client-sw-fetch",
    filePathTemplate: "src/sw/fetch.ts",
    act: 3,
    tags: ["config"],
    cleanLines: [
      ctx('self.addEventListener("fetch", (event) => {'),
      add("  const url = new URL(event.request.url);"),
      add('  if (!url.pathname.startsWith("/api/{{entityPlural}}")) return;'),
      add(
        '  event.respondWith(networkFirst(event.request, { cacheName: "{{entityPlural}}-v3" }));',
      ),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 3,
        buggyText: "  event.respondWith(fetch(event.request)); // offline support next sprint",
        tell: "Offline mode that requires the network. Bold product decision.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 3,
        buggyText: "  event.respondWith(cacheFirst(event.request)); // + rewrote push handlers",
        tell: "A fetch-handler diff whose header says src/sw/push.ts (+356 −340).",
        filePathOverride: "src/sw/push.ts",
        diffStatOverride: { added: 356, removed: 340 },
      },
    ],
  },
  {
    id: "ht-act3-client-optimistic-water",
    filePathTemplate: "src/hooks/use-water-{{entity}}.ts",
    act: 3,
    tags: ["ui"],
    cleanLines: [
      ctx("export function useWater{{entityType}}() {"),
      add("  const qc = useQueryClient();"),
      add("  return useMutation({"),
      add("    mutationFn: {{fnName}},"),
      add("    onMutate: async (id: string) => {"),
      add('      await qc.cancelQueries({ queryKey: ["{{entityPlural}}"] });'),
      add(
        '      qc.setQueryData<{{entityType}}[]>(["{{entityPlural}}"], (old) => markWatered(old ?? [], id));',
      ),
      add("    },"),
      add("  });"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 5,
        buggyText: '      qc.cancelQueries({ queryKey: ["{{entityPlural}}"] });',
        tell: "In-flight refetches land after the optimistic update and un-water the plant.",
      },
      {
        bugType: "null_check",
        lineIndex: 6,
        buggyText:
          '      qc.setQueryData<{{entityType}}[]>(["{{entityPlural}}"], (old) => markWatered(old, id));',
        tell: "old is undefined on a cold cache. First-time users can't water anything.",
      },
    ],
  },
  {
    id: "ht-act3-client-uv-forecast",
    filePathTemplate: "src/lib/{{fnName}}.ts",
    act: 3,
    tags: ["ui", "api"],
    cleanLines: [
      ctx("export async function {{fnName}}(coords: GeolocationCoordinates) {"),
      add(
        "  const params = new URLSearchParams({ lat: `${coords.latitude}`, lon: `${coords.longitude}` });",
      ),
      add("  const res = await fetch(`/api/weather/uv?${params}`);"),
      add("  if (!res.ok) throw new WeatherError(res.status);"),
      add("  return UvForecast.parse(await res.json());"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 2,
        buggyText:
          "  const res = await fetch(`https://api.weatherly.dev/uv?${params}&key=sprout_dev_key_99`);",
        tell: "The weather API key in a client fetch. Every visitor now shares our quota.",
      },
      {
        bugType: "type_escape",
        lineIndex: 4,
        buggyText: "  return (await res.json()) as UvForecast;",
        tell: "A cast instead of a parse. When the API changes, sunlightScore becomes NaN.",
      },
    ],
  },
  {
    id: "ht-act3-client-analytics",
    filePathTemplate: "src/lib/analytics.ts",
    act: 3,
    tags: ["ui", "config"],
    cleanLines: [
      ctx(
        "export function track(event: SproutEvent, props: Record<string, string | number> = {}) {",
      ),
      add("  if (!consent.analytics) return;"),
      add("  queue.push({ event, props, at: clock.now(), session: sessionId() });"),
      add("  if (queue.length >= BATCH_SIZE) void flush();"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 3,
        buggyText: "  if (queue.length > BATCH_SIZE) void flush();",
        tell: "Batches of BATCH_SIZE + 1. The beacon tips over the 64 KB limit on Launch Day.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 1,
        buggyText: "  if (!consent.analytics && !isLaunchWeek()) return;",
        tell: "Skips consent during launch week and edits public/legal/privacy.html (+88 −41).",
        filePathOverride: "public/legal/privacy.html",
        diffStatOverride: { added: 88, removed: 41 },
      },
    ],
  },
  {
    id: "ht-act3-client-push-subscribe",
    filePathTemplate: "src/push/{{fnName}}.ts",
    act: 3,
    tags: ["ui", "config"],
    cleanLines: [
      ctx("export async function {{fnName}}() {"),
      add("  const permission = await Notification.requestPermission();"),
      add('  if (permission !== "granted") return null;'),
      add("  const registration = await navigator.serviceWorker.ready;"),
      add(
        "  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });",
      ),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: "  const registration = navigator.serviceWorker.ready;",
        tell: "ready is a Promise. registration.pushManager is undefined, so nobody gets reminders.",
      },
      {
        bugType: "type_escape",
        lineIndex: 4,
        buggyText:
          "  return (registration as any).pushManager.subscribe({ userVisibleOnly: true });",
        tell: "as any hides the missing applicationServerKey. Chrome rejects every subscription.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
