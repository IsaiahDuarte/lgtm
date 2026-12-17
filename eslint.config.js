import { resolve } from "node:path";
import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import importX from "eslint-plugin-import-x";
import tseslint from "typescript-eslint";

const LGTM_ROOT = import.meta.dirname;
const TSCONFIG_PATH = resolve(LGTM_ROOT, "tsconfig.json");

const CORE_READONLY_EXPORTS = [
  "./selectors",
  "./content",
  "./assert.ts",
  "./commands.ts",
  "./domain-types.ts",
  "./events.ts",
  "./squawk-types.ts",
  "./state.ts",
  "./units.ts",
];

const ARCHITECTURE_ZONES = [
  {
    target: "./src/core",
    from: ["./src/shell", "./src/render", "./src/ui", "./src/platform", "./src/main.ts"],
    message: "src/core/ may import only from src/core/.",
  },
  {
    target: "./src/shell",
    from: ["./src/render", "./src/ui", "./src/main.ts"],
    message: "src/shell/ may import only from src/core/, src/shell/, and src/platform/.",
  },
  {
    target: "./src/render",
    from: ["./src/ui", "./src/platform", "./src/shell", "./src/main.ts"],
    message:
      "src/render/ may import only from src/core/ (types, selectors, content) and src/render/.",
  },
  {
    target: "./src/render",
    from: "./src/core",
    except: CORE_READONLY_EXPORTS,
    message:
      "src/render/ may import from src/core/ only via contract types, selectors/, or content/ (not step.ts or sim internals).",
  },
  {
    target: "./src/ui",
    from: ["./src/render", "./src/platform", "./src/shell", "./src/main.ts"],
    message: "src/ui/ may import only from src/core/ (types, selectors, content) and src/ui/.",
  },
  {
    target: "./src/ui",
    from: "./src/core",
    except: CORE_READONLY_EXPORTS,
    message:
      "src/ui/ may import from src/core/ only via contract types, selectors/, or content/ (not step.ts or sim internals).",
  },
  {
    target: "./src/platform",
    from: ["./src/shell", "./src/render", "./src/ui", "./src/main.ts"],
    message: "src/platform/ may not import from shell, render, ui, or main.",
  },
];

const NO_ENUM_SYNTAX = {
  selector: "TSEnumDeclaration",
  message: "Use string literal unions and `as const` objects instead of enums.",
};

const NO_IMPORT_META_ENV_SYNTAX = {
  selector:
    'MemberExpression[object.type="MetaProperty"][object.meta.name="import"][object.property.name="meta"][property.name="env"]',
  message: "Read import.meta.env only inside src/platform/target.ts.",
};

const CORE_FORBIDDEN_GLOBALS = [
  "window",
  "document",
  "navigator",
  "location",
  "localStorage",
  "sessionStorage",
  "fetch",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
  "performance",
  "Date",
];

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
      "node_modules/**",
      "sw.js",
      "eslint.config.js",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  importX.flatConfigs.typescript,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: LGTM_ROOT,
      },
    },
    settings: {
      "import-x/extensions": [".ts"],
      "import-x/resolver": {
        typescript: {
          project: TSCONFIG_PATH,
        },
      },
    },
    rules: {
      "import-x/no-cycle": "error",
      "import-x/no-restricted-paths": ["error", { basePath: LGTM_ROOT, zones: ARCHITECTURE_ZONES }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-expect-error": true,
          "ts-nocheck": true,
          "ts-check": false,
        },
      ],
      "no-restricted-syntax": ["error", NO_ENUM_SYNTAX, NO_IMPORT_META_ENV_SYNTAX],
      "no-warning-comments": [
        "error",
        { terms: ["todo", "fixme", "hack", "xxx"], location: "anywhere" },
      ],
      "max-depth": ["error", 3],
      "no-nested-ternary": "error",
      "max-lines": ["warn", { max: 300, skipBlankLines: false, skipComments: false }],
      "max-lines-per-function": ["warn", { max: 40, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ["src/**/*.ts", "tools/**/*.ts", "e2e/**/*.ts"],
    rules: {
      "import-x/no-default-export": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
    },
  },
  {
    // Single file permitted to read Vite's import.meta.env for build target / mode gating.
    files: ["src/platform/target.ts"],
    rules: {
      "no-restricted-syntax": ["error", NO_ENUM_SYNTAX],
    },
  },
  {
    // Branded unit constructors are the single isolated location allowed to cast numbers to branded types.
    files: ["src/core/units.ts"],
    rules: {
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "as", objectLiteralTypeAssertions: "never" },
      ],
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
    },
  },
  {
    files: ["src/core/**/*.ts"],
    ignores: ["src/core/**/*.test.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        ...CORE_FORBIDDEN_GLOBALS.map((name) => ({
          name,
          message: `${name} is forbidden inside pure src/core/. Pass time or platform effects through the shell.`,
        })),
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "Math",
          property: "random",
          message: "Use the seeded Rng from src/core/rng.ts instead of Math.random().",
        },
        {
          object: "Date",
          property: "now",
          message: "Pass dt through Tick commands instead of reading Date.now().",
        },
      ],
    },
  },
  {
    files: ["server/**/*.{js,mjs}"],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      parserOptions: {
        projectService: false,
      },
      globals: {
        Blob: "readonly",
        Buffer: "readonly",
        FormData: "readonly",
        Request: "readonly",
        Response: "readonly",
        TextDecoder: "readonly",
        TextEncoder: "readonly",
        URL: "readonly",
        caches: "readonly",
        clearTimeout: "readonly",
        console: "readonly",
        crypto: "readonly",
        fetch: "readonly",
        process: "readonly",
        setTimeout: "readonly",
      },
    },
    rules: {
      ...tseslint.configs.disableTypeChecked.rules,
      "max-lines": "off",
      "max-lines-per-function": ["warn", { max: 40, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ["server/test.mjs"],
    rules: {
      "max-lines-per-function": "off",
    },
  },
  {
    files: ["**/*.test.ts", "e2e/**/*.spec.ts"],
    rules: {
      "max-lines-per-function": "off",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-expect-error": "allow-with-description",
          "ts-nocheck": true,
          "ts-check": false,
        },
      ],
    },
  },
  eslintConfigPrettier,
);
