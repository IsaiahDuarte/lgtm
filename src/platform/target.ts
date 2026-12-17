/** Supported build targets driven by Vite build mode. */
export type AppTarget = "web" | "android";

/** Single place in the codebase that reads import.meta.env to select the runtime target. */
export function resolveAppTarget(mode: string): AppTarget {
  return mode === "android" ? "android" : "web";
}

/** Registers the service worker only in production web/PWA builds (never dev or Android). */
export function shouldRegisterServiceWorker(target: AppTarget, isProd: boolean): boolean {
  return target === "web" && isProd;
}

/** Active build target for this bundle. */
export const APP_TARGET: AppTarget = resolveAppTarget(import.meta.env.MODE);

/** Whether this runtime bundle should register ./sw.js. */
export const SHOULD_REGISTER_SW: boolean = shouldRegisterServiceWorker(
  APP_TARGET,
  import.meta.env.PROD,
);
