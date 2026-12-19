import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 2 tsconfig, Docker, CI workflow, env, Vite, alerting, and lint-config hunk templates. */
export const ACT2_CONFIG_HUNKS = [
  {
    id: "ht-act2-config-tsconfig",
    filePathTemplate: "tsconfig.json",
    act: 2,
    tags: ["config"],
    cleanLines: [
      ctx("{"),
      ctx('  "compilerOptions": {'),
      add('    "strict": true,'),
      add('    "noUncheckedIndexedAccess": true,'),
      add('    "skipLibCheck": true,'),
      add('    "target": "ES2022"'),
      ctx("  }"),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 2,
        buggyText: '    "strict": false,',
        tell: "strict: false. YOLO stance fixed 312 type errors at once by turning types off.",
      },
      {
        bugType: "type_escape",
        lineIndex: 3,
        buggyText: '    "noImplicitAny": false,',
        tell: "noImplicitAny: false. Every untyped parameter is now any, by policy.",
      },
    ],
  },
  {
    id: "ht-act2-config-dockerfile",
    filePathTemplate: "Dockerfile",
    act: 2,
    tags: ["config"],
    cleanLines: [
      ctx("FROM node:22-slim AS runtime"),
      add("WORKDIR /app"),
      add("COPY --from=build /app/dist ./dist"),
      add("ENV NODE_ENV=production"),
      add("USER node"),
      add('CMD ["node", "dist/server.js"]'),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 3,
        buggyText: "ENV NODE_ENV=production TERAFLOP_API_KEY=bluefin_ai_demo_7",
        tell: "A key baked into an image layer. docker history will remember it forever.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 4,
        buggyText: "USER root",
        tell: "Runs as root, and the diff header says infra/images/base.Dockerfile (+144 −131).",
        filePathOverride: "infra/images/base.Dockerfile",
        diffStatOverride: { added: 144, removed: 131 },
      },
    ],
  },
  {
    id: "ht-act2-config-ci-workflow",
    filePathTemplate: ".github/workflows/ci.yml",
    act: 2,
    tags: ["config", "test"],
    cleanLines: [
      ctx("jobs:"),
      ctx("  test:"),
      ctx("    runs-on: ubuntu-latest"),
      ctx("    steps:"),
      add("      - run: npm ci"),
      add("      - run: npm run typecheck"),
      add("      - run: npm test -- --coverage"),
      add("      - run: npx secretlint --maskSecrets"),
    ],
    bugVariants: [
      {
        bugType: "deleted_tests",
        lineIndex: 6,
        buggyKind: "remove",
        buggyText: "      - run: npm test -- --coverage",
        tell: "The test step is gone. CI is green in 14 s. Marcus calls it a velocity win.",
      },
      {
        bugType: "hallucinated_import",
        lineIndex: 7,
        buggyText: "      - run: npx secret-scan-tflop --fail-on-findings",
        tell: "secret-scan-tflop does not exist. CI fails with 'command not found'.",
      },
    ],
  },
  {
    id: "ht-act2-config-env",
    filePathTemplate: "src/server/env.ts",
    act: 2,
    tags: ["config", "schema"],
    cleanLines: [
      ctx("const Env = z.object({"),
      add("  TERAFLOP_API_KEY: z.string().min(1),"),
      add("  PAGERBELL_TOKEN: z.string().min(1),"),
      add("  AI_DAILY_TOKEN_BUDGET: z.coerce.number().int().positive(),"),
      ctx("});"),
      ctx("export const env = Env.parse(process.env);"),
    ],
    bugVariants: [
      {
        bugType: "hardcoded_secret",
        lineIndex: 2,
        buggyText: '  PAGERBELL_TOKEN: z.string().default("pb_demo_token_13"),',
        tell: "A default token. Prod pages on-call with the dev key, then stops paging at all.",
      },
      {
        bugType: "type_escape",
        lineIndex: 5,
        buggyKind: "add",
        buggyText: "export const env = process.env as unknown as z.infer<typeof Env>;",
        tell: "as unknown as: the env is never parsed. A missing key is undefined at 3 am.",
      },
    ],
  },
  {
    id: "ht-act2-config-vite-proxy",
    filePathTemplate: "vite.config.ts",
    act: 2,
    tags: ["config"],
    cleanLines: [
      add('import react from "@vitejs/plugin-react";'),
      ctx(""),
      ctx("export default defineConfig({"),
      ctx("  plugins: [react()],"),
      add("  server: {"),
      add('    proxy: { "/api/ai": { target: "http://localhost:8787", changeOrigin: true } },'),
      add("  },"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import react from "@vitejs/plugin-react-ai";',
        tell: "plugin-react-ai is not a real plugin. It is, however, a great pitch deck.",
      },
      {
        bugType: "hardcoded_secret",
        lineIndex: 5,
        buggyText:
          '    proxy: { "/api/ai": { target: AI_URL, headers: { "x-api-key": "bluefin_ai_demo_7" } } },',
        tell: "The proxy injects a hardcoded key. Every dev build ships it to the browser.",
      },
    ],
  },
  {
    id: "ht-act2-config-alert-rules",
    filePathTemplate: "src/server/alerts/rules.ts",
    act: 2,
    tags: ["config"],
    cleanLines: [
      ctx("export const ALERT_RULES = ["),
      add(
        '  { name: "claims-api 5xx", metric: "http_5xx_rate", threshold: 0.05, severity: "sev2" },',
      ),
      add('  { name: "p95 latency", metric: "http_p95_ms", threshold: 1200, severity: "sev3" },'),
      add(
        '  { name: "queue depth", metric: "bullmq_waiting", threshold: 5000, severity: "sev3" },',
      ),
      ctx("] satisfies readonly AlertRuleConfig[];"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 4,
        buggyKind: "add",
        buggyText: "] as any;",
        tell: "as any on the alert rules. severity: 'sev0-ish' now compiles and never pages.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 3,
        buggyText:
          '  { name: "queue depth", metric: "bullmq_waiting", threshold: 5000 }, // + billing',
        tell: "An alert-rule diff that actually rewrote infra/billing/alerts.tf (+318 −296).",
        filePathOverride: "infra/billing/alerts.tf",
        diffStatOverride: { added: 318, removed: 296 },
      },
    ],
  },
  {
    id: "ht-act2-config-eslint",
    filePathTemplate: "eslint.config.js",
    act: 2,
    tags: ["config"],
    cleanLines: [
      ctx("export default tseslint.config({"),
      ctx("  rules: {"),
      add('    "@typescript-eslint/no-floating-promises": "error",'),
      add('    "@typescript-eslint/no-explicit-any": "error",'),
      add('    "@typescript-eslint/no-non-null-assertion": "error",'),
      ctx("  },"),
      ctx("});"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 2,
        buggyText: '    "@typescript-eslint/no-floating-promises": "off",',
        tell: "no-floating-promises: off. Every missing await is now a surprise for on-call.",
      },
      {
        bugType: "type_escape",
        lineIndex: 3,
        buggyText: '    "@typescript-eslint/no-explicit-any": "off",',
        tell: "no-explicit-any: off. YOLO stance celebrates with 140 new anys by lunch.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
