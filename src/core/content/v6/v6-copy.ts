import type { VibeOutcome } from "../../state-v6";

/** Outcome captions shown after the 1.2s Vibe Check slot-reel reveal. */
export const VIBE_OUTCOME_CAPTIONS: Readonly<Record<VibeOutcome, readonly string[]>> = {
  win: [
    "Worked first try (somehow)",
    "Green across the board. Do not ask how.",
    "Zero tests run, zero tests failed.",
    "Shipped on pure intuition and caffeine.",
  ],
  warn: [
    "Works on my machine",
    "Compiled with 47 warnings. Still counts.",
    "Minor edge case in Safari. Shipping anyway.",
    "Tech debt invoice will arrive next quarter.",
  ],
  fire: [
    "Incident! Prod is on fire.",
    "Vibes were immaculate. Prod was not.",
    "PagerBell just woke up the whole timezone.",
    "Turns out that skipped test was load-bearing.",
  ],
};

/** Captions displayed on the ONE-SHOT jackpot banner pill. */
export const ONE_SHOT_CAPTIONS: readonly string[] = [
  "Teraflop one-shotted it. Nobody will ever be able to maintain this.",
  "Single prompt, full commit. Don't breathe on it.",
  "100% vibes, 0% documentation, somehow passes.",
  "Deleted 400 lines, added 380, fixed three tickets you hadn't read.",
  "A senior engineer wept softly and clicked Approve.",
];

/** Legacy file names smashed during "The Rewrite" 30s minigame. */
export const REWRITE_LEGACY_FILES: readonly string[] = [
  "utils_old_FINAL(2).js",
  "jquery-1.4.2-patched.js",
  "billing_v1_DO_NOT_TOUCH.ts",
  "auth_temp_2019.js",
  "legacy_router_copy.ts",
  "hotfix_friday_night.js",
  "god_object_manager.ts",
  "compat_ie11_shim.js",
  "date_parser_regex.ts",
  "global_state_singleton.js",
  "email_cron_v2_final.ts",
  "mystery_webpack_plugin.js",
  "session_cookie_hack.ts",
  "xml_rpc_bridge.js",
  "migrations_manual_99.sql",
  "feature_flags_hardcoded.ts",
  "cache_invalidation_todo.js",
  "retry_loop_infinite.ts",
];

/** Clean Rust module names revealed as each Rewrite block is smashed. */
export const REWRITE_RUST_MODULES: readonly string[] = [
  "auth.rs",
  "billing.rs",
  "router.rs",
  "scheduler.rs",
  "telemetry.rs",
  "cache.rs",
  "pipeline.rs",
  "storage.rs",
  "worker.rs",
  "session.rs",
  "parser.rs",
  "metrics.rs",
  "mailer.rs",
  "gateway.rs",
  "ledger.rs",
  "engine.rs",
];

/** Unrequested features Teraflop Workstation wanders off to build. */
export const WANDER_FEATURES: readonly string[] = [
  "Dark mode for the 404 page",
  "Confetti on password reset",
  "AI-powered 'Contact Us' button",
  "Animated loading spinner for the footer",
  "Sound effects for hovering over pricing",
  "A built-in Snake game on /healthz",
  "Auto-translating error logs into haikus",
  "Gamified cookie consent banner",
  "3D rotating company logo in WebGL",
  "Keyboard shortcuts for the Terms of Service",
  "Custom cursor trail on the login form",
  "Live weather widget inside billing settings",
  "Emoji reactions for invoice PDFs",
  "Subtle 3D tilt on the unsubscribe button",
  "Darker dark mode (OLED pitch black)",
  "Micro-animations for empty search results",
];

/** Unrequested refactors Teraflop Workstation silently breaks on a `broke` wander roll. */
export const WANDER_BROKE_FEATURES: readonly string[] = [
  "refactored billing into a custom state machine",
  "replaced the date library with inline regex",
  "renamed three prod env vars for aesthetic consistency",
  "migrated session storage to an experimental fork",
  "optimized auth by skipping one tiny check",
];

/** Offline agent report headline templates. */
export const OFFLINE_AGENT_COPY = {
  cleanSuffix: "didn't break anything (suspicious)",
  onCallSuffix: "On-Call Bot handled every page while you slept",
  defaultAgentName: "Teraflop Workstation",
} as const;
