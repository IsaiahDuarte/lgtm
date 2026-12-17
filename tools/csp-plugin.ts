import type { Plugin } from "vite";

const CHARSET_MARKER = '<meta charset="UTF-8" />';

/** Strict Content Security Policy injected into production HTML builds only (so dev HMR works). */
export const STRICT_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://lgtm-api.onlyadmins.net; object-src 'none'; base-uri 'self'; form-action 'none'";

/** Injects the strict CSP meta tag immediately after the charset meta tag. */
export function injectCspIntoHtml(html: string): string {
  if (!html.includes(CHARSET_MARKER)) {
    throw new Error(`index.html is missing required marker: ${CHARSET_MARKER}`);
  }
  const metaTag = `<meta http-equiv="Content-Security-Policy" content="${STRICT_CSP}" />`;
  return html.replace(CHARSET_MARKER, () => `${CHARSET_MARKER}\n    ${metaTag}`);
}

/** Vite build-only plugin that injects the strict CSP meta tag into dist/index.html. */
export function cspPlugin(): Plugin {
  return {
    name: "lgtm-csp-inject",
    apply: "build",
    transformIndexHtml(html) {
      return injectCspIntoHtml(html);
    },
  };
}
