# LGTM

A mobile-first incremental game about vibe coding in 2026 — prompt code, swipe diffs to LGTM or tap to catch subtle AI bugs before they hit prod, survive pager incidents, buy better models, and watch your team's Squawk feed react. Installable as a PWA and playable offline.

**[Play Online at lgtm.onlyadmins.net](https://lgtm.onlyadmins.net)**

![Desktop gameplay — 3-pane Zed/Linear workspace with diff editor, conveyor pipeline, Upgrades, and Squawk](e2e/screenshots/app-1280x800.png)

## Features

- **Real TypeScript diff review & swipe-to-LGTM** — realistic code hunks with subtle bugs (`hallucinated_import`, `off_by_one`, `null_check`, `missing_await`, `type_escape`, `deleted_tests`, `hardcoded_secret`, `stub`, `n_plus_one`, `agent_wandered`), tap-to-catch, hold-to-skim, and Bug Sense
- **CI / PR conveyor & live incidents** — PRs stream through CI, Priya's review, and Merge to Production; escaped bugs trigger Sev-1 pager incidents with log triage and MTTR tiers
- **Squawk team feed** — live `#general`, `#deploys`, `#incidents`, and DMs from Priya, Marcus, Dana, and Theo
- **Deterministic pure TypeScript core** — zero-dependency fixed-tick simulation, human-speed balance simulator, versioned saves with 3 slots, WebAudio SFX, and strict CSP
- **Mobile-first Zed/Linear UI & offline PWA** — responsive 360px–1280px layout, light/dark themes, reduced motion, large text support, and service worker offline caching (~92 KB gzipped)

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="e2e/screenshots/app-390x844.png" alt="Mobile gameplay at 390x844 with diff editor, pipeline conveyor, and thumb bar" width="300" /><br />
      <sub><b>Mobile Gameplay</b> — 390×844 diff editor, pipeline &amp; thumb bar</sub>
    </td>
    <td align="center" width="50%">
      <img src="e2e/screenshots/app-700x800.png" alt="Split tablet layout at 700x800" width="360" /><br />
      <sub><b>Tablet Layout</b> — 700×800 split workspace</sub>
    </td>
  </tr>
</table>

## Development

```bash
npm install
npm run dev       # Vite dev server
npm run check     # typecheck, eslint, prettier, vitest coverage, content & balance targets
npm run build     # production web bundle in dist/
```
