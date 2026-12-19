import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 3 Vite, autoscaling, rate-limit, env, tsconfig, CI, and error-reporting hunk templates. */
export const ACT3_CONFIG_HUNKS = [
  {
    id: "ht-act3-config-vite",
    filePathTemplate: "vite.config.ts",
    act: 3,
    tags: ["config"],
    cleanLines: [
      add('import react from "@vitejs/plugin-react";'),
      ctx(""),
      ctx("export default defineConfig({"),
      add("  plugins: [react()],"),
      add('  build: { target: "es2022", sourcemap: "hidden" },'),
      add("  define: { __SPROUT_VERSION__: JSON.stringify(pkg.version) },"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 5,
        buggyText: '  define: { __WEATHER_KEY__: JSON.stringify("sprout_dev_key_99") },',
        tell: "define inlines the key into the client bundle. View source, get a free API.",
      },
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import react from "@vitejs/plugin-react-swc-turbo";',
        tell: "plugin-react-swc-turbo is not real. Turbo remains, as ever, just a vibe.",
      },
    ],
  },
  {
    id: "ht-act3-config-autoscaler",
    filePathTemplate: "infra/k8s/api-hpa.yaml",
    act: 3,
    tags: ["config"],
    cleanLines: [
      ctx("apiVersion: autoscaling/v2"),
      ctx("kind: HorizontalPodAutoscaler"),
      ctx("spec:"),
      add("  minReplicas: 3"),
      add("  maxReplicas: 60"),
      add("  metrics:"),
      add("    - type: Resource"),
      add("      resource: { name: cpu, target: { type: Utilization, averageUtilization: 65 } }"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 4,
        buggyText: "  maxReplicas: 3",
        tell: "min = max = 3. The autoscaler is decorative. Launch Day says hi.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 7,
        buggyText:
          "      resource: { name: cpu, target: { type: Utilization, averageUtilization: 95 } }",
        tell: "Bumped the CPU target and rewrote infra/dns/records.tf (+77 −80). On launch week.",
        filePathOverride: "infra/dns/records.tf",
        diffStatOverride: { added: 77, removed: 80 },
      },
    ],
  },
  {
    id: "ht-act3-config-rate-limits",
    filePathTemplate: "src/server/rate-limits.ts",
    act: 3,
    tags: ["config", "api"],
    cleanLines: [
      ctx("export const limits = {"),
      add('  signup: { windowSec: 60, max: 5, keyBy: "ip" },'),
      add('  water: { windowSec: 10, max: 20, keyBy: "user" },'),
      add('  feed: { windowSec: 60, max: 120, keyBy: "user" },'),
      ctx("} satisfies Record<string, RateLimitRule>;"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 4,
        buggyKind: "add",
        buggyText: "} as Record<string, any>;",
        tell: "as Record<string, any>: max: '20' compiles, and the limiter compares strings.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 3,
        buggyText: '  feed: { windowSec: 60, max: 120, keyBy: "user" }, // + new CDN rules',
        tell: "A rate-limit diff whose header says infra/cdn/rules.ts (+260 −244).",
        filePathOverride: "infra/cdn/rules.ts",
        diffStatOverride: { added: 260, removed: 244 },
      },
    ],
  },
  {
    id: "ht-act3-config-env",
    filePathTemplate: "src/server/env.ts",
    act: 3,
    tags: ["config", "schema"],
    cleanLines: [
      ctx("const Env = z.object({"),
      add("  DATABASE_URL: z.string().url(),"),
      add("  VAPID_PRIVATE_KEY: z.string().min(40),"),
      add('  BILLING_SECRET_KEY: z.string().startsWith("sk_"),'),
      ctx("});"),
      ctx("export const env = Env.parse(process.env);"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 3,
        buggyText: '  BILLING_SECRET_KEY: z.string().default("sk_live_demo_c0ffee"),',
        tell: "A default live billing key. Every preview deploy can now charge real cards.",
      },
      {
        bugType: "type_escape",
        lineIndex: 5,
        buggyKind: "add",
        buggyText: "export const env = process.env as any;",
        tell: "process.env as any. A missing VAPID key is undefined until the first push.",
      },
    ],
  },
  {
    id: "ht-act3-config-tsconfig",
    filePathTemplate: "tsconfig.json",
    act: 3,
    tags: ["config"],
    cleanLines: [
      ctx("{"),
      ctx('  "compilerOptions": {'),
      add('    "strict": true,'),
      add('    "exactOptionalPropertyTypes": true,'),
      add('    "noUncheckedIndexedAccess": true,'),
      add('    "paths": { "@/*": ["./src/*"] }'),
      ctx("  }"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 4,
        buggyText: '    "noUncheckedIndexedAccess": false,',
        tell: "Theo turned it off: 'too many red squiggles'. Every array index now lies.",
      },
      {
        bugType: "hallucinated_import",
        lineIndex: 5,
        buggyText:
          '    "paths": { "@/*": ["./src/*"], "@teraflop/*": ["./node_modules/@teraflop/magic/*"] }',
        tell: "Maps @teraflop/* to a package that was never installed. Imports resolve to nothing.",
      },
    ],
  },
  {
    id: "ht-act3-config-ci-shards",
    filePathTemplate: ".github/workflows/ci.yml",
    act: 3,
    tags: ["config", "test"],
    cleanLines: [
      ctx("jobs:"),
      ctx("  check:"),
      ctx("    strategy: { matrix: { shard: [1, 2, 3, 4] } }"),
      ctx("    steps:"),
      add("      - run: npm ci"),
      add("      - run: npm run lint -- --max-warnings 0"),
      add("      - run: npx vitest run --shard=$SHARD/4"),
    ],
    bugVariants: [
      {
        bugType: "deleted_tests",
        lineIndex: 6,
        buggyKind: "remove",
        buggyText: "      - run: npx vitest run --shard=$SHARD/4",
        tell: "The test step is gone from all four shards. Four green checkmarks of nothing.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyKind: "add",
        buggyText: "    strategy: { matrix: { shard: [1, 2, 3] } }",
        tell: "Three shards for a /4 split. A quarter of the tests never run. CI: very green.",
      },
    ],
  },
  {
    id: "ht-act3-config-error-reporting",
    filePathTemplate: "src/lib/error-reporting.ts",
    act: 3,
    tags: ["config"],
    cleanLines: [
      ctx("initErrorReporting({"),
      add("  dsn: env.ERRORS_DSN,"),
      add("  release: __SPROUT_VERSION__,"),
      add("  sampleRate: 1.0,"),
      add("  tracesSampleRate: 0.05,"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 1,
        buggyText: '  dsn: "https://sprout_dsn_demo_31@errors.sprout.app/2",',
        tell: "A DSN with its key, inline. Anyone can now file errors as Sprout. They will.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 4,
        buggyText: "  tracesSampleRate: 1.0, // + retuned every alert threshold",
        tell: "Traces at 100 % and a rewrite of infra/alerts/sprout.yaml (+145 −150).",
        filePathOverride: "infra/alerts/sprout.yaml",
        diffStatOverride: { added: 145, removed: 150 },
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
