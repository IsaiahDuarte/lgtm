import { describe, expect, it } from "vitest";
import { resolveAppTarget, shouldRegisterServiceWorker } from "./target";

describe("platform target resolution", () => {
  it("resolves android mode to android and all other modes to web", () => {
    expect(resolveAppTarget("android")).toBe("android");
    expect(resolveAppTarget("production")).toBe("web");
    expect(resolveAppTarget("development")).toBe("web");
    expect(resolveAppTarget("web")).toBe("web");
  });

  it("registers the service worker only for production web builds", () => {
    expect(shouldRegisterServiceWorker("web", true)).toBe(true);
    expect(shouldRegisterServiceWorker("web", false)).toBe(false);
    expect(shouldRegisterServiceWorker("android", true)).toBe(false);
    expect(shouldRegisterServiceWorker("android", false)).toBe(false);
  });
});
