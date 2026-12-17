import { defineConfig } from "vite";
import { cspPlugin } from "./tools/csp-plugin.ts";
import { swManifestPlugin } from "./tools/sw-manifest-plugin.ts";

export default defineConfig(({ mode }) => ({
  base: "./",
  build: {
    manifest: true,
    sourcemap: false,
  },
  plugins: [cspPlugin(), swManifestPlugin(mode)],
}));
