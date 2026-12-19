import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 3 Teraflop Megacluster lane, file-lock, merge-resolution, review-bot, and PR hunk templates. */
export const ACT3_SWARM_HUNKS = [
  {
    id: "ht-act3-swarm-assign-lanes",
    filePathTemplate: "tools/swarm/assign-lanes.ts",
    act: 3,
    tags: ["config", "api"],
    cleanLines: [
      ctx("export function assignLanes(tasks: readonly SwarmTask[], laneCount: number) {"),
      add("  const lanes = Array.from({ length: laneCount }, (): SwarmTask[] => []);"),
      add("  tasks.forEach((task, i) => lanes[i % laneCount]?.push(task));"),
      add("  return lanes;"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText: "  tasks.forEach((task, i) => lanes[i % (laneCount - 1)]?.push(task));",
        tell: "The last lane never gets work. You bought 8 lanes and use 7.",
      },
      {
        bugType: "type_escape",
        lineIndex: 1,
        buggyText: "  const lanes: any[] = Array.from({ length: laneCount }, () => []);",
        tell: "lanes: any[]. A lane can now hold a task, a string, or another lane.",
      },
    ],
  },
  {
    id: "ht-act3-swarm-file-locks",
    filePathTemplate: "tools/swarm/claim-files.ts",
    act: 3,
    tags: ["config", "api"],
    cleanLines: [
      ctx("export async function claimFiles(laneId: string, paths: readonly string[]) {"),
      add(
        "  const taken = await locks.findMany({ where: { path: { in: [...paths] }, NOT: { laneId } } });",
      ),
      add("  if (taken.length > 0) return { ok: false, conflicts: taken.map((l) => l.path) };"),
      add("  await locks.createMany({ data: paths.map((path) => ({ path, laneId })) });"),
      add("  return { ok: true, conflicts: [] };"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: "  locks.createMany({ data: paths.map((path) => ({ path, laneId })) });",
        tell: "Returns ok before the locks exist. Two lanes edit PlantCard.tsx at once. <<<<<<<",
      },
      {
        bugType: "stub",
        lineIndex: 1,
        buggyText: "  const taken: FileLock[] = []; // locking is overkill",
        tell: "No lock check. Every lane edits every file. Merge conflicts: yes.",
      },
      {
        bugType: "n_plus_one",
        lineIndex: 1,
        buggyText:
          "  const taken = await Promise.all(paths.map((p) => locks.findFirst({ where: { path: p } })));",
        tell: "One lock query per path. The 10,482-file task takes the lock table down.",
      },
    ],
  },
  {
    id: "ht-act3-swarm-resolve-hunk",
    filePathTemplate: "tools/swarm/resolve-hunk.ts",
    act: 3,
    tags: ["config"],
    cleanLines: [
      ctx("export function resolveHunk(ours: string, theirs: string, spec: TaskSpec): string {"),
      add("  if (ours === theirs) return ours;"),
      add("  const oursScore = specMatch(ours, spec);"),
      add("  const theirsScore = specMatch(theirs, spec);"),
      add("  return oursScore >= theirsScore ? ours : theirs;"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 4,
        buggyText: "  return ours; // theirs is probably fine too",
        tell: "Always picks ours. Lane 3's entire day of work silently disappears.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 1,
        buggyText: "  if (ours === theirs) return ours; // + resolved billing conflicts too",
        tell: "A resolver diff that also 'resolved' src/billing/webhook.ts (+503 −611).",
        filePathOverride: "src/billing/webhook.ts",
        diffStatOverride: { added: 503, removed: 611 },
      },
    ],
  },
  {
    id: "ht-act3-swarm-run-sprint",
    filePathTemplate: "tools/swarm/run-sprint.ts",
    act: 3,
    tags: ["config", "api"],
    cleanLines: [
      add('import { Swarm } from "@teraflop/swarm";'),
      ctx(""),
      add(
        'const swarm = new Swarm({ model: "teraflop-megacluster", lanes: env.SWARM_LANES, apiKey: env.TERAFLOP_KEY });',
      ),
      ctx(""),
      ctx("export async function runSprint(tickets: readonly Ticket[]) {"),
      add("  const results = await swarm.run(tickets.map(toTaskSpec), { maxFilesPerLane: 40 });"),
      add('  return results.filter((r) => r.status === "ready_for_review");'),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { Swarm } from "@teraflop/swarm-infinite";',
        tell: "swarm-infinite is not a package. It is the Series B pitch.",
      },
      {
        bugType: "hardcoded_secret",
        lineIndex: 2,
        buggyText:
          'const swarm = new Swarm({ model: "teraflop-megacluster", lanes: 8, apiKey: "sprout_swarm_demo_1" });',
        tell: "The Teraflop key, inline, in a file all eight lanes copy into their branches.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 5,
        buggyText:
          "  const results = await swarm.run(tickets.map(toTaskSpec), { maxFilesPerLane: Infinity });",
        tell: "maxFilesPerLane: Infinity. The diff header says infra/terraform/main.tf (+6211 −4271).",
        filePathOverride: "infra/terraform/main.tf",
        diffStatOverride: { added: 6211, removed: 4271 },
      },
    ],
  },
  {
    id: "ht-act3-swarm-pr-summary",
    filePathTemplate: "tools/swarm/summarize-pr.ts",
    act: 3,
    tags: ["api"],
    cleanLines: [
      ctx("export async function summarizePr(pr: PullRequest) {"),
      add("  const files = await git.diffStat(pr.base, pr.head);"),
      add("  const risky = files.filter((f) => RISKY_PATHS.some((p) => f.path.startsWith(p)));"),
      add(
        "  return teraflop.complete({ system: PR_SUMMARY_PROMPT, input: { files: files.length, risky } });",
      ),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 1,
        buggyText: "  const files = git.diffStat(pr.base, pr.head);",
        tell: "files is a Promise. files.filter throws, so the big PR's summary reads 'Error'.",
      },
      {
        bugType: "n_plus_one",
        lineIndex: 1,
        buggyText:
          "  const files = await Promise.all(pr.paths.map((p) => git.diffStat(pr.base, pr.head, p)));",
        tell: "One git diff per file. For 10,482 files, the summary arrives after the launch.",
      },
    ],
  },
  {
    id: "ht-act3-swarm-review-bot",
    filePathTemplate: "tools/review-bot/run.ts",
    act: 3,
    tags: ["config", "api"],
    cleanLines: [
      ctx("export async function runReviewBot(pr: PullRequest): Promise<Verdict> {"),
      add("  const findings = await teraflop.reviewBatch(pr.hunks, REVIEW_RUBRIC);"),
      add('  const blocking = findings.filter((f) => f.severity === "blocking");'),
      add('  if (blocking.length > 0) return { verdict: "changes_requested", blocking };'),
      add('  return { verdict: "approved", blocking: [] };'),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 1,
        buggyText: "  const findings: Finding[] = []; // review is slow, skip for now",
        tell: "The review bot reviews nothing and approves everything. It's you, in Act 1.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 3,
        buggyText: '  if (blocking.length > 1) return { verdict: "changes_requested", blocking };',
        tell: "Needs two blocking findings to block. One SQL injection is fine, apparently.",
      },
    ],
  },
  {
    id: "ht-act3-swarm-conflict-markers",
    filePathTemplate: "tools/swarm/assert-no-conflicts.ts",
    act: 3,
    tags: ["config", "test"],
    cleanLines: [
      ctx("export function assertNoConflictMarkers(files: readonly ChangedFile[]) {"),
      add("  const marked = files.filter((f) => /^(<{7}|={7}|>{7})( |$)/m.test(f.contents));"),
      add("  if (marked.length === 0) return;"),
      add("  throw new MergeConflictError(marked.map((f) => f.path));"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 1,
        buggyText:
          "  const marked = files.filter((f) => /^(<{6}|={6}|>{6})( |$)/m.test(f.contents));",
        tell: "{6} instead of {7}: real conflict markers sail straight through to prod.",
      },
      {
        bugType: "stub",
        lineIndex: 3,
        buggyText: '  console.warn("conflict markers found", marked.length);',
        tell: "Warns and ships. <<<<<<< HEAD is now in production CSS.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
