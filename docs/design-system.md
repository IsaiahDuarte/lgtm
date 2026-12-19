# LGTM: Design System (v3, "Tactile Terminal")

The visual language for LGTM. **Tokens** live in [`src/ui/tokens.css`](../src/ui/tokens.css), and that file is the single source of truth. **Bundled fonts** are declared in [`src/ui/styles/fonts.css`](../src/ui/styles/fonts.css). **Icons** live in [`src/ui/icons.svg`](../src/ui/icons.svg) with typed ids in [`src/ui/icon-ids.ts`](../src/ui/icon-ids.ts). **Static prototypes** live in [`design/`](../design/index.html) (v2 era) and **screenshots** in [`design/screenshots/`](../design/screenshots/).

> Prototypes are static HTML/CSS: no game logic, no JS, no external URLs. They show *layout and states*, not behaviour. Component CSS lives in `design/proto.css`. It is a reference for the shell lane, not production code.

**v3 direction ("Tactile Terminal", approved fork F1-A).** v2 ("think Zed or Linear") got the editor right and the *game* wrong: graphite panes, 1px hairlines, system fonts and one indigo accent on everything is the grammar of a SaaS dashboard, and nothing on screen looked pressable, collectable or physical. v3 keeps the dark editor and real TypeScript, and borrows Rico's Haul's material: every pressable has a 2px edge and a solid 4px drop it presses into, numbers and button labels are set in bundled IBM Plex Mono, one warm **approve** colour owns the money path, **gold** owns the next thing you can buy, indigo is demoted to focus and links, and big moments get their own colour **bands**.

> **Status.** §1–§4 and §9 are v3 and authoritative. §5–§9a still describe the shipped v2 layout; UI Waves A & B (2-pane desktop F2-A, the single Review verb F3-A, the PR card stage, event takeovers) rewrite them. Where they conflict with §1, §1 wins.

## 1. Principles

1. **Quiet chrome, *tactile* controls, loud payoffs.**
   - *Chrome* (panes, headers, tab strips, the editor canvas) stays near-neutral graphite (paper in light) split by 1px hairlines.
   - *Controls* are physical: `.tactile-btn` = 2px `--edge` + a solid `--press-drop` (4px) bottom shadow + a 1px top bevel. On `:active` the face translates down into its drop (`translateY(--press-drop)`, shadow → 0). The drop is reserved with `margin-bottom`, so pressing never moves the layout.
   - *Payoffs* (a ship, a catch, a buy, a boss) are allowed to be loud: big Plex Mono numbers, a band, a burst. Loudness is earned by an event, never ambient.
2. **Colour discipline: one colour, one job.**

   | Colour | Token | Owns | Never |
   | --- | --- | --- | --- |
   | Approve (LGTM mint-lime) | `--approve*` | The ONE primary path per region: LGTM / Prompt / Commit / Ship in the dock, and `+$` payoff floats | Status, tabs, selection, "on" toggles |
   | Gold | `--gold*` | **Next Buy** and the **Golden Prompt**: an opportunity you can take right now | Achievements, bosses, warnings |
   | Indigo | `--accent*`, `--focus-ring` | Focus rings, links, selection / current tab, the **Review** verb | Primary or money actions, "affordable" |
   | Bands | `--band-{incident,boss,conflict,finale}*` | Event takeovers only (red / orange / cyan / violet) | Anything outside a takeover |
   | Status | `--ok` `--danger` `--sense` `--info` | Pass/fail/heat/in-progress, always with a glyph or label | Buttons |
   | Currency | `--cur-*` | The currency glyph tint only; amounts stay neutral | Fills |

   At most **one approve-filled and one gold-filled control are visible per region**. Every other affordable thing is a neutral tactile control (affordable = solid face; saving up = outline + fill bar).
3. **Pane splits are hairlines; controls are edges.** Panes go edge to edge, split by translucent 1px hairlines (`--border-subtle` / `--border` / `--border-strong`), drawn as `box-shadow: inset` so they never change layout. No boxes inside boxes. The 2px `--edge` belongs to pressables (and takeover bands) only, which is exactly how the eye tells "read" from "press".
4. **Type has a job.** IBM Plex Sans (400/600) carries UI text. IBM Plex Mono (500/700, `--font-display`) carries code, **every number, price and timer**, and tactile button labels, with tabular, slashed-zero figures. Both are bundled (no network, no tofu-prone system lottery).
5. **The editor is the stage.** It gets ≥ 55% of a 390×844 phone. Nothing covers the active hunk or the Clicker Dock.
6. **One icon = one meaning.** `trophy`, `star` and `medal` mean *achievement* and nothing else. Events use their takeover glyph, opportunities use `golden-prompt` / `next-buy`, "new" uses `new-mechanic`, each upgrade effect has its own `upg-*` glyph, and emoji never render raw (§9).
7. **Never colour alone.** Every state has a glyph, a sign or a label too: diff `+`/`−`, ✓ on accepted rows, ✗ + "Fix" on bounced PRs, flame + amber wash for Bug Sense, lock + "Locked", fill bar + ETA for "saving up", `@` in mention pills, a title + icon on every band.
8. **Thumb-first.** Primary actions sit in the bottom ~40% of a phone. Every tappable element is ≥ `--touch-min` (44px); compact visuals keep a 44px hit area through `.hit`.
9. **Original parody, not pastiche.** Squawk is an original chat app with a yellow parrot mark as its only brand colour. Our fictional AI vendor is **Teraflop** (`Tab-complete / Toaster / Workstation / Mainframe / Megacluster`), with zero real-world AI model or vendor product names anywhere in player-facing copy (enforced by `npm run check:content` and `src/core/content/brand.test.ts`). The existing `i-quill` feather glyph means **Story** (badges, first-run hints), never the AI vendor.

### 1.1 The 5-second visual gate

The E2E matrix proves *correctness* (no overflow, AA contrast), not *clarity*. Before a UI wave is called done, take 390×844 dark screenshots at **t = 0, t = 30 s and t = 3 min** (plus one 1280×800) and check each in five seconds, without reading body copy:

- [ ] **One focal point:** you can say where to look in under a second.
- [ ] **One instruction channel:** the next action is stated in exactly one place (the dock), not repeated in a cue row, a coach and a card.
- [ ] **One approve fill and at most one gold fill** per region; indigo appears only on focus, links, selection or Review.
- [ ] **≤ 3 header metrics**, and one goal bar.
- [ ] **Code ≥ 55%** of the phone viewport while a hunk is active.
- [ ] **Every pressable looks pressable** (edge + drop) and nothing that isn't pressable has an edge.
- [ ] **No tofu `□`, no achievement glyph outside achievements.**
- [ ] Squint test: approve, gold and any band are the only saturated areas on screen.

## 2. Token architecture

```
tokens.css
 1.  Theme-independent scales  :root                    fonts, type, space, radii, hairline, edge/drop, touch, layout, z, motion
 2.  Dark literals             :root, [data-theme="dark"]   semantic colour tokens as literal values + elevation
 3.  Light literals            [data-theme="light"]          same names, literal values + elevation
 4.  Semantic aliases          :root, [data-theme], [data-text-scale]   var()-derived tokens (incl. --press-shadow*)
 4b. High contrast             @media (prefers-contrast: more) + [data-contrast="more"]
 5.  Reduced motion            @media (prefers-reduced-motion) + [data-reduced-motion="true"]
 6.  Large text                [data-text-scale="large"]
 7.  Wide screens              @media (min-width: 64rem)
```

- Sections 2 and 3 declare the *semantic* tokens (`--bg-*`, `--fg-*`, `--approve*`, `--gold*`, `--band-*`, `--accent*`, `--syn-*` …) directly as literals. A theme is just a different set of literal values for the same names.
- **Why section 4 exists.** A custom property whose value is `var(--x)` resolves *where it is declared*. Redeclaring the aliases on every theme/scale hook makes them re-resolve inside any themed subtree (dark and light side by side in `design/index.html`). That is why the `--press-shadow*` composites live in section 4: they read `--edge` and `--approve-edge`, which differ per theme.
- **Rule:** sections 2 and 3 hold literals only, and anything that is a `var()` goes in section 4.

**Hooks**, set by the shell on `<html>`. All of them also work on any subtree.

| Attribute | Values | Effect |
| --- | --- | --- |
| `data-theme` | `dark` (default, also when absent) · `light` | Swaps every colour + elevation token |
| `data-contrast` | `more` | Same as `prefers-contrast: more`: solid hairlines (30/45/60%), `--fg-muted`/`--fg-subtle` raised, pure-black `--edge`. No setting writes it yet (a Settings toggle can, via `applyDocumentPrefs`) |
| `data-reduced-motion` | `true` | Same as the OS media query: durations → 0, `--motion-scale` → 0, `--shake-amp` → 0 |
| `data-text-scale` | `large` | `--text-scale: 1.15`; taller hunk lines, summary rows and header row 2 |
| `data-mode` | `flow` · `incident` | Screen-wide moods (Flow State scrim; incident frame + breathing) |

Components read **semantic** tokens only. Forced-colours mode (Windows High Contrast) is separate: `src/ui/styles/forced-colors.css`.

## 3. Token families

### 3.1 Typography

Bundled faces (SIL OFL 1.1, [`public/fonts/OFL.txt`](../public/fonts/OFL.txt)), shared with Rico's Haul. Latin-1 woff2 subsets, **≈ 79 KB total**, `font-display: swap`, same-origin (`font-src 'self'`):

| Family | Weight | File | Size | Used for |
| --- | --- | --- | --- | --- |
| IBM Plex Sans | 400 | `IBMPlexSans-Regular-Latin1.woff2` | 20.5 KB | Body, labels (also serves 500) |
| IBM Plex Sans | 600 | `IBMPlexSans-SemiBold-Latin1.woff2` | 21.7 KB | Titles, emphasis (also serves 700) |
| IBM Plex Mono | 500 | `IBMPlexMono-Medium-Latin1.woff2` | 17.4 KB | Code (also serves 400) |
| IBM Plex Mono | 700 | `IBMPlexMono-Bold-Latin1.woff2` | 17.4 KB | Numbers, prices, timers, tactile labels (also serves 600) |

- Other weights snap to the nearest bundled face by the CSS matching rules, so nothing is synthesised.
- Glyphs outside Latin-1 (arrows `→`, `◆`, `·`-adjacent symbols, CJK) fall back per character to the rest of each stack.
- **Font URLs** are written root-relative (`url("/fonts/…")`) in `fonts.css`. Vite treats `/fonts/` as a `public/` file and, with `base: "./"`, rewrites it to `../fonts/…` next to the hashed CSS in `dist/assets/`, so one build serves `/`, a GitHub Pages / NAS subpath and the Capacitor WebView. Do **not** write `./fonts/…`: Vite can't resolve it at build time (warning) and the browser then looks in `dist/assets/fonts/` (404).
- The service worker runtime-caches the fonts on first load; they are not in the build-manifest precache list yet (`tools/sw-manifest-plugin.ts` only precaches manifest chunks).

| Token | Value |
| --- | --- |
| `--font-sans` | `"IBM Plex Sans"`, Inter, `system-ui`, -apple-system, Segoe UI, Roboto, Noto Sans, Helvetica Neue, DejaVu Sans, Arial, sans-serif |
| `--font-mono` | `"IBM Plex Mono"`, JetBrains Mono, Zed Mono, `ui-monospace`, SF Mono, Cascadia Code, Roboto Mono, Menlo, Consolas, DejaVu Sans Mono, Liberation Mono, monospace |
| `--font-display` | `var(--font-mono)`: every number, price, timer and tactile button label |
| `--font-emoji` | Platform colour-emoji fonts. **Do not rely on it**: render emoji through `reaction-icons.ts` (§9) |
| `--font-num-variant` | `tabular-nums slashed-zero` on every counter, rate, timer, price and hash |

| Token | Base | Use |
| --- | --- | --- |
| `--fs-2xl` | 26px | Big moments |
| `--fs-xl` | 20px | Header balance |
| `--fs-lg` | 16px | Pane titles |
| `--fs-md` | 14px | Body, buttons, upgrade names |
| `--fs-sm` | 13px | Secondary text, list rows |
| `--fs-xs` | 12px | Meta, timestamps, rates, file names |
| `--fs-2xs` | 11px | Badges, micro labels |
| `--fs-code` | 13px (14px wide) | Editor |

- Each size is `calc(var(--fs-*-base) * var(--text-scale))`, so large text scales everything in one place and still stacks with browser zoom (all sizes are rem).
- Line heights: `--lh-tight 1.15`, `--lh-snug 1.3`, `--lh-body 1.45`, `--lh-code 1.6`.
- Weights: 400 / 500 / 600 / 700 (see the snapping above). Titles and the balance use `--tracking-tight`; small uppercase labels use `--tracking-caps`.

### 3.2 Colour

| Family | Key tokens | Notes |
| --- | --- | --- |
| Surfaces | `--bg-sunken` `#09090b`, `--bg-app` / `--bg-editor` `#0d0e11`, `--bg-editor-active` `#111217`, `--bg-surface` `#121317`, `--bg-raised` `#181a20`, `--bg-hover`, `--bg-selected`, `--bg-scrim` | Tiny steps. Light: `#ffffff` app/editor/raised, `#f7f8f9` surface, `#eff1f4` sunken. |
| Hairlines | `--border-subtle` / `--border` / `--border-strong` | Translucent 7 / 11 / 18% (dark). Pane splits only. |
| Text | `--fg-strong`, `--fg`, `--fg-muted`, `--fg-subtle`, `--fg-on-accent` | All ≥ 4.5:1 on every surface. |
| **Tactile** | `--edge`, `--tactile-face{,-hover,-pressed}`, `--tactile-fg`, `--tactile-highlight` | Dark: `--edge #030304`, face `#23262f`. Light: `--edge #2a2e37` (a dark ink edge on paper), face `#ffffff`. |
| **Approve** | `--approve` (fill), `--approve-hover`, `--approve-ink` (text on fill), `--approve-edge` (the drop under the fill), `--approve-fg` (approve text on surfaces), `--approve-bg` (tint) | Dark fill `#8be17a` / ink `#0a1f0c` / edge `#3f8f35` / fg `#8be17a`. Light fill `#7cd66b` / ink `#0a1f0c` / edge `#2f7a26` / fg `#1c7a2a`. The fill keeps its identity on paper; the outer 2px `--edge` carries the boundary. |
| **Gold** | `--gold`, `--gold-hover`, `--gold-ink`, `--gold-edge`, `--gold-fg`, `--gold-bg` | Dark fill `#f2c14e` / ink `#1f1503` / edge `#a8771c`. Light fill `#f5c443` / edge `#9a6a10` / fg `#875a00`. |
| **Bands** | `--band-{incident,boss,conflict,finale}` (fill) + `-ink` (text on band) + `-fg` (band text on surfaces) + `-bg` (region wash) | Dark fills `#ff6b6b` / `#ff9b45` / `#4cc9d6` / `#b79cff`; light fg `#b42318` / `#a34700` / `#0a6b77` / `#6a40d6`. Utility classes `.band-*` in `base.css`. |
| Accent (indigo) | `--accent` `#8790f5`, `--accent-fill`, `--accent-fill-hover`, `--accent-bg`, `--accent-border`, `--focus-ring` | **Focus, links, selection, Review only.** `--accent-fill` remains for existing components until Waves A/B move primaries to `--approve`. |
| Status | `--ok`, `--danger`, `--sense`, `--info`, each with `-bg` / `-border` | Desaturated; always paired with a glyph or label. |
| Currencies | `--cur-usd`, `--cur-tokens`, `--cur-xp`, `--cur-lessons`, `--cur-resume` | Glyph tint only. |
| Editor | `--syn-*`, `--diff-*`, `--sense-*` | Every colour ≥ 4.5:1 on the editor and on the add-line wash. |
| Dock waiting | `--cmd-*` | Dark glass while waiting (streaming, refilling, shipping). |
| Pipeline | `--stage-*`, `--test-*` | Tints the 12px stage icon only. |
| Squawk | `--sq-*`, `--avatar-*` | Parrot yellow is the only brand colour. |
| Notices / Flow / Incident | `--banner-*`, `--flow*`, `--incident*` | v2 notice slot tokens; the takeover bands supersede `--incident` for full events. |

### 3.3 Space, radii, hairlines, tactile material, elevation

- **Space** (4px grid): `--space-px`, `0-5` (2), `1` (4), `1-5` (6), `2` (8), `2-5` (10), `3` (12), `4` (16), `5` (20), `6` (24), `8` (32), `10` (40), `12` (48).
- **Radii:** `--radius-xs` 3px (code chips, kbd), `-sm` 5px (compact tactile, chips), `-md` 8px (tactile buttons, popovers), `-lg` 12px (sheets, banners), `-pill`.
- **Hairline:** `--hairline: 1px`. Every pane split is exactly this.
- **Tactile material:**

  | Token | Value | Use |
  | --- | --- | --- |
  | `--edge-w` | 2px | Border of every pressable and band |
  | `--press-drop` / `--press-drop-sm` | 4px / 2px | Drop depth = press travel (default / compact) |
  | `--press-shadow` / `-sm` | `inset 0 1px 0 var(--tactile-highlight), 0 var(--press-drop) 0 var(--edge)` | Neutral resting state |
  | `--press-shadow-approve` / `-gold` | `0 drop 0 var(--approve-edge), 0 drop 0 var(--edge-w) var(--edge)` | Coloured key side, outlined by the edge (Haul's double drop) |
  | `--press-shadow-pressed` | `0 0 0 var(--edge)` | `:active` / `[data-pressed="true"]` |

  **`.tactile-btn`** (`base.css`) is opt-in: add one tone (`.tactile-approve`, `.tactile-gold`, `.tactile-danger`) and optionally `.tactile-sm`. It uses `--font-display` bold labels and `min-height: --touch-min`. `data-pressed="true"` mirrors `:active` for Space / hold-repeat. Disabled (`:disabled` or `aria-disabled="true"`) rests flat on a neutral drop, takes `--fg-muted`, and never presses. Under reduced motion the press still happens instantly (it is a state, not an animation). In forced-colours mode the drop and bevel are dropped and the edge becomes `ButtonText` (approve/gold → `Highlight`).
- **Elevation:** `--elev-0…4` plus `--drop-shadow`, only for things that float (sheets, banners). Pressables use the drop, never elevation.

### 3.4 Touch & layout

| Token | Value | Use |
| --- | --- | --- |
| `--touch-min` | **44px** | Every tappable thing (WCAG 2.5.5 / platform minimum) |
| `--touch-comfy` | 48px | Primary icon buttons |
| `--touch-hero` | 52px | Hero buttons in dialogs (`.v1-choice`) |
| `--touch-dock` | max(56px, 3.5rem) | Clicker Dock primary + secondary |
| `--hunk-line-h` | 22px (26px large) | Streaming / active / reviewing hunk lines (stepped via the Review button, not tappable) |
| `--hunk-row-h` | 28px (32px large) | A collapsed accepted hunk (one summary row) |
| `--header-h` | 52px (`3.25rem`) | Single-row header: brand mark · balance · Career goal bar · optional capacity alert · `?` Guide · `⚙` Settings |
| `--tabbar-h` | 56px | Phone bottom bar (`[lead slot: Quick-Buy / Back key] [Upgrades] [Squawk]` — flat chrome tabs, one tactile lead key) |
| `--editor-gutter-w` | 44px | Line numbers + Bug Sense marker |
| `--page-gutter` | 12px (16px wide) | Side padding |

### 3.5 Z-index layers

| Layer | z | Contents |
| --- | --- | --- |
| `--z-editor` | 20 | Editor (ticket bar, PR strip, code) |
| `--z-flow-scrim` | 25 | Flow State dimming… |
| `--z-flow-lift` | 26 | …except the editor + Clicker Dock, lifted above it |
| `--z-header` | 30 | Single-row header (no popover, no z-index override) |
| `--z-thumb` | 40 | Clicker Dock |
| `--z-sheet` | 50 | Phone bottom bar + full-height side view (`Upgrades` / `Squawk` / `Career`), Review Queue drawer |
| `--z-banner` | 60 | Boot notices only (corrupt save, debug pill) |
| `--z-fx` | 70 | Confetti / particles (`pointer-events: none`) |
| `--z-incident-frame` | 75 | Static incident border (`pointer-events: none`) |
| `--z-modal` | 80 | Utility dialogs (`Settings`, `How to play`), Ending Credits (top-layer `<dialog>`) |
| `--z-live` | 90 | aria-live announcer, tooltips |

### 3.6 Motion

- **Durations:** `--dur-instant` 80ms, `-fast` 140ms, `-base` 200ms, `-slow` 320ms, `-stamp` 360ms (the accept "settle"), `-ambient` 2400ms (loops ≤ 0.5 Hz).
- **Easings:** `--ease-out`, `--ease-in-out`, `--ease-stamp` (a hint of overshoot, accept-settle only).
- `--motion-scale` (multiply any travel distance by it) and `--shake-amp` 4px (**incidents and bosses only**).
- Under reduced motion (OS **or** in-game toggle):
  - Every duration is 0 and `--motion-scale`/`--shake-amp` are 0.
  - Ambient loops stop.
  - Dock `+$` / `+XP` pops fade in place (no travel) and the `$` bump does not scale.
  - State changes still happen instantly, with the same icons and labels.

## 4. Contrast (WCAG 2.2)

Computed from `tokens.css` (sRGB relative luminance, translucent tokens composited over their real backdrop). **141 pairs × 2 themes, 0 failures.** Text targets AA 4.5:1 (including `--fg-subtle`, line numbers and every syntax colour). The Prompt label targets AAA 7:1. Focus rings and other non-text UI target 3:1.

| Pair | Dark | Light | Target |
| --- | --- | --- | --- |
| `fg` on `bg-app` | 13.43 | 13.59 | 4.5 |
| `fg-muted` on `bg-selected` (worst surface) | 6.07 | 6.40 | 4.5 |
| `fg-subtle` on `bg-surface` / `bg-selected` (worst) | 5.72 / 4.66 | 5.41 / 4.70 | 4.5 |
| `accent` on `bg-surface` / `bg-selected` | 6.49 / 5.28 | 5.55 / 4.82 | 4.5 |
| `accent` on `accent-bg` (mention wash) | 5.50 | 4.92 | 4.5 |
| `fg-on-accent` on `accent-fill` (LGTM, Next Buy) | 4.70 | 4.70 | 4.5 |
| `ok` / `danger` / `sense` / `info` on `bg-hover` (worst surface) | 6.35 / 5.43 / 6.84 / 6.30 | 4.93 / 4.95 / 4.88 / 4.83 | 4.5 |
| status colour on its own `-bg` tint (worst) | 5.65 (danger) | 4.74 (info) | 4.5 |
| `cur-usd` / `tokens` / `xp` / `lessons` / `resume` on `bg-raised` | 7.74 / 7.16 / 7.28 / 8.11 / 10.28 | 5.73 / 5.61 / 5.59 / 5.68 / 7.12 | 4.5 |
| `syn-text` on `bg-editor` | 12.49 | 14.95 | 4.5 |
| `syn-keyword` / `function` / `type` on `bg-editor` | 7.81 / 8.17 / 8.73 | 6.14 / 5.65 / 5.84 | 4.5 |
| `syn-string` / `number` / `property` on `bg-editor` | 9.90 / 8.53 / 7.63 | 5.48 / 5.71 / 5.92 | 4.5 |
| `syn-comment` on `bg-editor` / on the add-line wash (lowest syntax) | 5.64 / 4.90 | 5.50 / 4.87 | 4.5 |
| `syn-line-no` on the add-line wash (worst) | 4.71 | 4.54 | 4.5 |
| `diff-del-fg` on `diff-del-bg` | 9.28 | 7.29 | 4.5 |
| `cmd-fg` on `cmd-bg` (Prompt label) | 15.23 | 15.65 | **7** |
| `cmd-hint` on `cmd-bg-top` | 6.15 | 6.13 | 4.5 |
| `sq-sidebar-fg` on `sq-sidebar-active` | 6.60 | 4.99 | 4.5 |
| `sq-badge-fg` on `sq-badge-bg` | 4.70 | 4.70 | 4.5 |
| `sq-link` on `sq-mention-bg` | 6.16 | 5.41 | 4.5 |
| `avatar-ink` on avatars (worst: Marcus) | 5.73 | 5.73 | 4.5 |
| `fg-muted` on `banner-bg` | 6.89 | 7.82 | 4.5 |
| `incident` on `incident-bg` | 5.98 | 4.73 | 4.5 |
| `preview-fg` on `preview-bg` | 10.67 | 13.59 | 4.5 |
| `stage-merge` on `bg-surface` | 8.39 | 5.50 | 4.5 |
| `focus-ring` on `bg-selected` (worst) | 5.76 | 3.84 | 3 |
| `flow` on `bg-surface` (non-text) | 7.65 | 5.40 | 3 |
| `border` / `border-strong` on `bg-surface` | 1.35 / 1.72 | 1.25 / 1.53 | decorative |

**v3 pairs** (same method; `#rrggbb` composites for translucent tints over `--bg-surface` / white):

| Pair | Dark | Light | Target |
| --- | --- | --- | --- |
| `approve-ink` on `approve` (fill / hover) | 10.83 / 11.98 | 9.63 / 10.74 | 4.5 |
| `approve-fg` on `bg-app` / `bg-surface` / `bg-raised` | 12.09 / 11.62 / 10.89 | 5.43 (white) / 5.11 / 4.80 (sunken) | 4.5 |
| `approve-fg` on `approve-bg` | 8.65 | 4.90 | 4.5 |
| `approve` fill vs `bg-app` (boundary) | 12.09 | — (edge carries it) | 3 |
| `approve-edge` vs `bg-app` / white | 4.77 | 5.34 | 3 |
| `gold-ink` on `gold` (fill / hover) | 10.72 / 12.08 | 11.02 / 12.17 | 4.5 |
| `gold-fg` on `bg-surface` / `bg-raised` / `gold-bg` | 11.06 / 10.36 / 8.36 | 5.65 / 6.01 (white) / 5.40 | 4.5 |
| `gold-edge` vs `bg-app` / white | 4.89 | 4.73 | 3 |
| `tactile-fg` on `tactile-face` | 12.92 | 18.90 | 4.5 |
| `fg-muted` on `tactile-face` | 6.07 | — | 4.5 |
| `--edge` vs white / sunken (light boundary) | — | 13.60 / 12.02 | 3 |
| `band-incident-ink` on fill / `-fg` on `bg-surface` / `-fg` on `-bg` wash | 6.96 / 7.40 / 6.46 | 7.65 / 6.57 / 5.82 | 4.5 |
| `band-boss` ink / fg / wash | 8.94 / 8.86 / 7.36 | 9.40 / 6.07 / 5.48 | 4.5 |
| `band-conflict` ink / fg / wash | 9.09 / 9.40 / 7.73 | 9.87 / 6.21 / 5.63 | 4.5 |
| `band-finale` ink / fg / wash | 8.20 / 8.14 / 6.81 | 9.47 / 6.33 / 5.61 | 4.5 |
| band fills vs `bg-app` (worst: incident) | 6.96 | — (edge carries it) | 3 |
| `focus-ring` vs `bg-app` (ring sits 2px off the face) | 7.35 | 4.70 | 3 |

- **The focus ring never sits on a fill.** `outline-offset: 2px` puts it on the surrounding surface, so it is measured against `--bg-app`, not against `--approve` (indigo on mint is only 1.6:1 in dark).
- **Light-theme fills are identified by their edge.** Mint, gold and band fills on white are under 3:1 by themselves; the 2px `--edge` (≥ 12:1) is the boundary and the `-ink` text (≥ 7.6:1) is the label.

- **Hairlines are decorative on purpose.** No control relies on its border to be identified: buttons carry a text label or an icon with an `aria-label`, and selected/active states add a glyph, weight or the accent underline. Focus is always the ≥ 3:1 ring.
- When you change any colour, re-run the checker (a small luminance script over the pairs above). It isn't committed; the core lane may want it as a unit test over `tokens.css`.
- `@media (forced-colors: active)` lives in `src/ui/styles/forced-colors.css`. Hairlines and tactile edges become `ButtonText`, the drop shadow is dropped, approve/gold primaries use `Highlight`, disabled uses `GrayText`, bands get a 3px `Mark` border, and state stays legible through icons and labels.

## 5. Breakpoints & test matrix

| Viewport | Represents | Layout |
| --- | --- | --- |
| **360×800** (+ large text) | Small Android | One view at a time. `@container hdr (max-width: 23rem)` hides `.hdr-mark` on both plain 360px (22.5rem) and 360 LT (Large Text scales via `--text-scale`, not root `rem`) so `$` and the Career goal bar stay legible while the `<h1 class="hdr-brand">` sr-only `LGTM` remains for assistive tech; bottom bar (`@container bar`) keeps `[lead slot][Upgrades][Squawk]` with zero truncation. |
| **390×844** (+ large text) | iPhone / reference phone | Single-row header (`mark · $ · goal-to-Career · ? · ⚙`) · editor · Notification Slot (directly above `.thumb`) · Clicker Dock · bottom bar `[Quick-Buy / Back key][Upgrades][Squawk]`. Upgrades, Squawk and Career open full-height inline views (`data-view`); the lead slot swaps to the tactile Back-to-Code key. Settings and How to play open as full-screen sheets (`< 40rem`) with sticky footers. |
| **700×800** | Small tablet / foldable | Same single column, centred at `--main-col-max` (`40rem`) with a hairline frame extending through header, workspace, side sheet and bottom bar. |
| **960×800 / 1280×800** | Desktop / landscape tablet | ≥ `60rem`: two panes `minmax(0, 64fr) minmax(20rem, 36fr)`: **Code │ Side rail**, split by one hairline. The rail has a 3-tab roving ARIA tablist (`Upgrades · Squawk · Career`) and a persistent `.rail-foot` Quick-Buy (hidden on Upgrades and when Squawk shows a pending DM decision). Phone bottom bar hides. |

- **Non-goal (v5):** a ≥ `90rem` three-column desk layout (`Code · Upgrades · Squawk` side by side) is intentionally out of scope; the 2-pane `64fr / 36fr` workbench remains the wide layout.

Every viewport (and large text) must show 0 horizontal overflow on the document, `.layout`, `.app` and `.side` (`e2e/layout-matrix.spec.ts`, `e2e/v5-nav-rethink.spec.ts`), and on every menu tab and takeover (`e2e/v1-notices.spec.ts`).

## 6. Header, Desks IA, Notification Slot & layering

```
┌───────────────────────────────────────────┐
│ ◧ LGTM │ $12.4K +$320/s │ goal › │ ? │ ⚙ │  single-row header (wordmark ≥ 60rem; sr-only h1 < 60rem)
├───────────────────────────────────────────┤
│                                           │
│  editor / PR / takeover                   │  Code desk
│                                           │
├───────────────────────────────────────────┤
│  Notification Slot: 0 or 1                │  ← in flow, directly above .thumb
├───────────────────────────────────────────┤
│  [ Review ] [        LGTM         ]       │  .thumb Clicker Dock
├───────────────────────────────────────────┤
│  [ Quick-Buy / Back ] [Upgr] [Squa]       │  phone bottom bar (flat chrome tabs)
└───────────────────────────────────────────┘
```

- **Header brand (`<h1 class="hdr-brand">`):** sole document `<h1>` ("LGTM"). On desktop (`≥ 60rem`) renders the 28px LGTM Key mark + `LGTM` wordmark in IBM Plex Mono Bold followed by an inset hairline before the `$` balance. Below `60rem` the wordmark is visually hidden (sr-only) and the mark compacts to 26px under `@container hdr (max-width: 26rem)` and hides under `max-width: 23rem` (plain 360px and 360 LT) so balance and Career goal never clip.

- **Unified IA ("Desks, not menus"):**
  - *Desks* (`Code`, `Upgrades`, `Squawk`) and *Archive* (`Career`: Badges · Stats · Endings · Leaders) are **inline views** (phone full-height sheet / desktop rail tablist), never modals. Global keys: `1` Code · `2` Upgrades · `3` Squawk · `4` Career (suppressed during takeovers).
  - *Utilities* (`How to play` `?`, `Settings` `,`) are **one-tap header buttons** opening top-layer `<dialog>` modals (full-screen sheets with sticky footers below `40rem`). No gear popover.
  - **Badge grammar:** neutral `.badge` = count of affordable upgrades; `.badge-accent` = count needing a decision (Squawk); `.badge-accent.badge-dot` = something new (`--accent` dot, never gold).
  - **Colour audit:** Join, Enter Endless Mode, Load, Done, and Replay are neutral `.tactile-btn` keys (never indigo `btn-primary`). Selected tabs and board pickers use flat chrome (`--bg-selected` + `--accent-border` inset). Leaderboard podium uses monochrome height + numerals + #1 crown (never status colours). Guide bug tells use monochrome `--bg-sunken` chips (never danger red).

- **One slot, one item** (`ui/notice-slot.ts`, model `ui/notice-model.ts`), picked by strict priority:
  1. DM decision (Decline / Accept),
  2. Golden Prompt: a full-width gold bar `Golden Prompt · 5× speed · 10s` + `Claim` (it never floats),
  3. incoming-event warning (incident red, Golden heads-up gold),
  4. urgent Squawk alert (tap opens the channel, ✕ dismisses),
  5. one celebration toast (milestone / perf review / achievement / offline catch-up), auto-dismissed
     after 4 s of being *visible* (its timer pauses while something more important holds the slot).
- **Calm chatter never interrupts.** Non-urgent Squawk messages only raise the Squawk tab's unread badge.
- **Active hunk stays in view.** `.hunks` uses `scroll-snap-type: y proximity` and the active hunk has `scroll-snap-align: end`. Accepted hunks collapse to 28px summary rows and scroll off the top.
- The phone side view (z 50) covers the workspace only because the player asked for it; the workspace is `inert` while covered.

## 7. Juice & restraint

**Do:**
- **Accept "settle"** (replaces the v1 stamp): on LGTM the hunk collapses into its summary row (✓ · file · `+4 −0` · hash) over `--dur-stamp` with `--ease-stamp`. No badge, no flash.
- **Click payout:** every accepted hunk floats a `+$X` pop (its `HunkAccepted.bountyDollars`) up out of the dock, sparks a small ring at the dock button (fx canvas), bumps the `$` balance once and plays the LGTM snap. Reviews pop `+N XP`.
- Every 5th accept lands a commit row (commit glyph + hash + lazy message).
- Eagle Eye: an inline diagnostic row with a text `+12 XP` chip.
- Merge to prod: a small confetti burst, and the PR item flips to "✓ Shipped".
- Numbers tick with tabular figures.
- Flow State: a warm glow and a scrim over everything **except** the editor and the Clicker Dock.
- Incidents: a static frame, a hazard stripe on the banner's top edge, 0.2 Hz breathing, and `--shake-amp` (4px) at incident start only.

**Don't:**
- No coloured edge stripes, rails or gutters to signal state.
- No flashing, ever: nothing faster than 0.5 Hz, and no full-screen colour flips.
- No shake outside incidents and bosses.
- No looping attention-grabbers on idle UI. The only ambient loops are the typing dots, the streaming caret and the incident breathing.
- No confetti for routine purchases.
- No sound-only or colour-only feedback.

Every animated element has a reduced-motion end state that carries the same information.

## 7a. V6 juice tiers

V6 ("Dopamine & Fun Overhaul") adds tiered payoffs (Ship Streak combo, crits, One-Shot, Ship Jackpot, Viral Surges, stickers) on top of §7. Tokens are in `tokens.css` (§1 scales, §2/§3 literals, §4 aliases). The amendments to the rules above:

| Rule | V6 amendment |
| --- | --- |
| **Gold** | Also tints **luck payoffs**: crit pops, the Ship Jackpot, combo ≥ ×3. Text, particles and outlines only; the one gold **fill** per region still belongs to the opportunity (Next Buy / Golden Prompt / The Rewrite). Tokens: `--crit` / `--crit-fg` (alias gold), `--crit-flash-bg` (one-shot wash, `--gold-fg` on it ≥ 5.3:1), `--combo-hot-glow` (×5.0 outline; `0 0 0 2px var(--edge)` with no blur in high contrast), `--combo-tier-{0,1,3,5}`. |
| **Motion** | `--micro-shake-amp` (2px, one cycle, the dock row only) on a crit. The playfield shake (`--shake-amp`) stays incidents and bosses only. New one-shot durations `--dur-reveal` 1200ms (Vibe Check and Jackpot reels), `--dur-crit` 520ms, `--dur-morph` 5000ms (Act 1→2 promotion), `--dur-converge` 2400ms (finale) are all 0 under reduced motion, and `--micro-shake-amp` becomes 0px. |
| **Bands** | `--band-surge` (+ `-ink` / `-fg` / `-bg`): magenta **positive chaos** (Viral Surge), ink on fill ≥ 7.7:1, fg on surface ≥ 6.9:1. `--band-rewrite` (+ `-ink` / `-fg` / `-bg`) is an alias of `--band-boss` (The Rewrite is a boss-grade event). |
| Status aliases | `--vibe-{win,warn,fire}`, `--lane-{coding,reviewing,conflict,shipping,idle}` (Era 3 org map), `--debt-{calm,warn,danger}` (Tech Debt meter) point at existing status/band tokens, so they never add a hue. |
| Stickers | `--sticker-paper` (die-cut paper, 17:1 vs `--bg-app` dark; white framed by `--edge` light) and `--sticker-shadow`. Gold rarity rings mark a collectible, not a control. |
| Layout rows | `.app` grid areas are `"surge" "editor" "notice" "golden" "thumb"`. `surge` (`--surge-band-h` 56px) and `golden` (`--golden-pin-h` 52px) are gap-free `auto` rows that collapse to 0px while empty, so Act 1 second 0 is pixel-identical. Other row heights: `--ticker-h` 24px, `--ops-strip-h` 32px, `--feed-card-h` 44px, `--lane-tile-h` 64px, `--spark-h` 28px, `--combo-rail-h{,-hot}` 3/4px (all grow in large text). |
| Layering | `--z-fx-banner` 71: the ONE-SHOT pill and jackpot dim (`--jackpot-dim`) sit above the fx canvas (70) and below the incident frame (75). |

Still forbidden: flashing (a "flash" is one ≤ 600ms fade, never a repeat), playfield shake on a crit, and gold fills on non-opportunity controls.

## 8. Content rules

- **Upgrade copy (spec §4):**
  - Name ≤ 2 words ("More Servers").
  - Effect ≤ 6 words ("+500 user capacity").
  - The joke goes in an italic flavor line ("The cloud is someone else's computer.").
  - Tags: `new-mechanic` glyph + *Changes play* / *New*, a lock icon + Act N. Never ☆ (achievements only).
- **Upgrade list:**
  - Linear-style hairline rows, sorted *affordable first*: Affordable (cheapest first) → Saving up (progress hairline + ETA) → Locked.
  - Prices are quiet bordered buttons. **The only filled button is Next Buy**, featured above the list.
  - **Buy all** (ghost button in the group header) buys cheapest-first while money lasts; its label shows the total.
- **Number format:**
  - `< 1,000`: integer with separators (`612`, `1,240`).
  - `≥ 1,000`: 3 significant digits with `K / M / B / T` (`41.2K`, `2.31M`, `9.80B`).
  - `≥ 1e15`: mantissa + exponent (`1.23e21`).
  - Rates add `/min` or `/s`; currencies prefix their glyph.
  - Longest expected string: `$9.99e23`.
  - Stress-tested at 360px (normal and large text) in `design/upgrades.html`.
- **Badges** cap at **99+**. Header and tab badges hang off the glyph's top-right; currency-tab badges sit beside the amount so the label never collides.
- **Profanity** is self-censored in Squawk (`f***`).

## 9a. Guidance & progressive disclosure

The first-time player must always be able to answer "what do I do right now?" from one place.

- **Clicker Dock** (`render/clicker-dock.ts`, model in `render/dock-model.ts`): ONE fixed spot at the
  bottom of the Game column for every core-loop click, so the thumb / cursor never hunts. The big indigo
  primary (≥ 56px; **Space always presses it**, hold to keep prompting) walks the loop:
  `Prompt Code` (`Writes change 3 of 5 · Costs 1 token`) → `Writing code…` (progress fill) → `LGTM`
  (`+$1 · Accept change 3 of 5`, the live click bounty) / `Looks Clean` while reviewing → `Commit & Open PR`
  (`All 5 changes ready — send PR to ship`) or `Commit (3/5)` (`Save progress toward PR`) → `Merge PR #3`
  (`Ship to users (+users & $/min)`) / `Deploy` / `Approve` / `Run CI` / `Fix PR #3` (`Patch caught bug ·
  Costs 2 tokens`) → `Refilling tokens…` (`Next prompt in m:ss`). PR numbers are the ticket's number, so
  `#3 Add a spinner` ships as `PR #3` everywhere. Priority: Open PR > Commit > the hunk under
  judgement > a PR waiting on you > writing code; a full pipeline swaps Open PR for the blocking Merge.
- **Secondary, right beside it:** `Review · Hunt bugs (+XP)` (`R`) only while a hunk is pending; `Auto-scan` (`S`,
  the skim that `skim_accuracy` improves) while reviewing. Nothing floats inside the code card.
- **Offer chip** above the dock (never pressed by Space): `Get promoted to Act 2` or `Start <Boss>` in
  calm moments.
- **No gestures.** No swipe, no hold-to-skim, no ghost hand: buttons + Space / R / S only.
- **Ticket bar + PR strip + status strip** (`render/editor-tabstrip.ts`, `render/pipeline-view.ts`,
  `render/editor-status.ts`): ticket `#N title`, model pill (2+ models), Flow mug (once charging) and a
  compact `Review queue (N)` pill (only with items); then `2 of 5 changes → PR` with a progress bar. The
  PR strip is ONE plain-English row (`PR #1: Make the button blue · Running tests (2/4)…`, `Ready to merge
  — tap Merge below`, `Bug caught in CI — tap Fix below`) with a 4-step hairline, and its own action
  button only when the dock is busy with something else. Below it, at most one
  calm line, only when relevant: the second-0 tip, the LGTM vs Review lesson (first 2 hunks: "LGTM ships
  fast (+$1) · Review hunts bugs (+XP)"), "Tap the buggy line…" while reviewing, the first-commit nudge,
  or a 5 s ship celebration ("Shipped #1! +2 users, now earning $40/min.").
- **The diff card** is pure, readable TypeScript: file header `+N −M`, 5–8 syntax-highlighted lines at
  `--fs-code-active` / `--hunk-line-h-active`, long lines wrap instead of fading out, and every line is a
  44px button while reviewing. Desktop gives the Game column `1.35fr` of the two columns.
- **Reveal rules** (`ui/disclosure.ts`), with nothing shown at 0:
  - the PR strip appears only while a PR is in flight (plus a brief "Shipped to users ✓");
  - the Review queue pill appears only when the queue has items;
  - header users and $/min appear only when non-zero;
  - the model chip appears only with 2 or more unlocked models;
  - the Flow mug appears only once it charges;
  - the Skills (XP) and Practices (L) tabs appear once that currency is earned, and the tab strip hides
    with a single tab;
  - the Next Buy CTA shows only when affordable;
  - Locked upgrades are collapsed behind Show.
- **Currency symbols** everywhere prices appear: `$` dollars, `XP` skills, `L` lessons.
- **Empty editor:** a calm "No code yet" state points at Prompt Code.

### Acts 2-3 reveal rules (Full V1)

Act 1 at second 0 looks exactly as above: no Acts 2-3 control exists until core state asks for it
(guarded by `e2e/v1-acts23.spec.ts` "Act 1 second 0 adds no Acts 2-3 noise").

- **Promotion:** once Act 1 is shipped and the XP is in, the dock's offer chip becomes
  "Get promoted to Act 2". Nothing else announces it.
- **Boss offers:** a startable Act boss appears only as the dock's offer chip ("Start The Audit"), and only
  in calm moments (prompting, rate-limited, shipping, done). It never shows during an event, a conflict,
  a job-hop offer, a running boss or the retry cooldown.
- **One shared dialog** (`ui/v1-overlay.ts`, model `ui/v1-model.ts`), priority conflict > finale > boss >
  job hop > Trophies. Every decision is a list of big `.v1-choice` buttons (≥ `--touch-hero`), and focus
  lands on the first one:
  - **Boss:** one big action, so Space / Enter press it. It shows a stage/timer chip and a progress meter.
  - **Merge conflict:** "Keep ours" / "Keep theirs" with mono code snippets, side by side at ≥30rem.
  - **Finale:** "LGTM: ship all 10,482 files" or "Review it". An ending you have already seen is
    marked "(seen)".
  - **Job hop:** three perks, plus a note listing what carries over.

  Decisions cannot be dismissed with Esc. The close button and achievement list are CSS-hidden for every
  kind except Trophies.
- **Career:** reached in 1 tap via the header `.hdr-goal` bar (phone and desktop) or the `Career` rail tab on desktop (or key `4`). Inline panel with 4 flat-chrome tabs (`Badges`, `Stats`, `Endings`, `Leaders`) and session last-tab memory; unseen badges surface as an `--accent` dot on `.hdr-goal-dot`, the rail tab, and the Badges sub-tab.
- **Settings & How to play:** 4-tab top-layer `<dialog>` utilities (`Display / Sound / Play / Saves` and `Basics / Bugs / Economy / Keys` + UI-only 6-step walkthrough replay), opened directly from header `⚙` and `?`.
- **Upgrades:** single-row currency tabs + `Buy max`, sticky group headers, `Locked` and `Owned` collapsed by default behind `Show`, and a gold `NEXT` tag on Quick-Buy's target.
- **Squawk:** unified unread-first stream with pinned DM decision card, sticky `N new · Mark all read` header, and a quiet `.sq-jump` chip when scrolled away from new messages.
- **Agent strip** (in the status strip): Swarm lane badges only with 2 or more lanes. The Teraflop Mainframe
  "Thinking…" bubble only while core has bubble text; tapping it gives XP.
- **Risk switches** (YOLO Mode, Friday Deploys): at the top of Tools, each appearing only once its unlock
  upgrade is owned.
- **Identity:** header row 2 names the act, company and live product version (`Act 1 · Bluefin v0.3`,
  `Act 2 · Bluefin v2.1`, `Act 3 · Sprout v1.0`); every ship bumps the minor version. The Squawk workspace
  becomes Sprout after the hop.
- **Squawk:** always-visible, one-tap channel tabs (`# general`, `# incidents`, `# random`, then `DMs`)
  with an accent underline on the active one and unread counts; only general, the open channel and
  channels with messages or unread show. No hidden drawer.
- **Toasts vs announcements:** achievements toast (check icon). Boss, ending, layoffs and merge-conflict
  moments are announced and have SFX, but get no toast, because the dialog or dock already carries
  them.
- **Static art** (the Squawk logo) lives in the precached icon sprite, not in JS.

## 9. Icons, one meaning each, and no raw emoji

- **Sprite:** `src/ui/icons.svg` (24px grid, round strokes, 1.75 default width set in CSS, `currentColor`, ids `i-*`) is fetched once at boot by `icon-sprite.ts` and referenced with `icon(id)` from `dom.ts`. `src/ui/icon-ids.ts` mirrors every id as the `SpriteIconId` union; `icon-sprite.test.ts` keeps the two in lockstep and fails on any `icon("…")` literal that has no symbol.
- **One icon = one meaning.** `ACHIEVEMENT_ICON_IDS` (`trophy`, `star`, `medal`) are reserved for achievements; tests enforce that takeovers and upgrades never use them.

| Family | Ids | Helper |
| --- | --- | --- |
| Event takeovers | `incident-siren`, `boss-shield`, `boss-audit` (The Audit), `merge-conflict`, `job-hop-offer`, `finale-rocket`, `conveyor-ship`, `pr-card` | `TAKEOVER_VISUALS[kind]` → `{ iconId, bandClass, label }` for `incident` / `boss` / `conflict` / `finale` |
| Opportunities & tags | `golden-prompt`, `next-buy`, `new-mechanic` | Replace ☆ on the Golden Prompt, Next Buy and the "New mechanic" tag |
| Upgrades | 51 `upg-*` glyphs (e.g. `upg-context`, `upg-tokens`, `upg-speed`, `upg-servers`, `upg-review`, `upg-sense`, `upg-auto`, `upg-shield`, `upg-model`, `upg-practice`, `upg-team`), plus `upg-tools` / `upg-skills` / `upg-practice` for tabs and `upg-scan` for the F3-A Auto-scan upgrade | `upgradeIconId(def)` (`upgrade-icons.ts`): id override → unlocked toggle → `UPGRADE_EFFECT_ICONS[effectKind]`, a Record exhaustive over `V1UpgradeEffectKind` |
| Squawk reactions | 32 `r-*` glyphs (`r-fire`, `r-skull`, `r-eyes`, `r-party`, `r-pray`, `r-laugh`, `r-heart`, `r-thumbs`, `r-shock`, `r-cry`, `r-bot`, `r-100`, …) plus shared one-meaning glyphs (`rocket`, `bug`, `mug`, `bolt`, `key`, `cat`, `alert`, `clock`, `bell`) | `reaction-icons.ts`: `reactionGlyph(raw)`, `renderReactionGlyph(raw)`, `reactionAriaLabel(raw, n)`, `splitEmojiText(text)` |
| V6 juice | `combo`, `crit` (4-point burst, never `star`), `one-shot`, `jackpot`, `dice`, `debt`, `rewrite`, `surge`, `stance-careful` / `stance-ultra` / `stance-yolo`, `autopilot`, `org-map`, `sparkline` (≠ `chart`), `benchmark`, `necromancer`, `wander`, `merge-lord` (≠ `crown`, the leaderboard #1) | `V6_ICON_IDS` (`icon-ids.ts`) |
| V6 stickers | 16 monochrome `stk-*` die-cut glyphs (`stk-friday`, `stk-10k-pr`, `stk-rm-rf`, `stk-wfm`, `stk-10x`, `stk-necro`, `stk-oneshot`, `stk-merge-lord`, `stk-rust`, `stk-front-page`, `stk-combo`, `stk-jackpot`, `stk-thinking`, `stk-blind`, `stk-autopilot`, `stk-apology`) | `STICKER_ICON_IDS`, tinted from existing palette tokens by `sticker-art.ts` |
| V7 tier emblems | 5 monochrome role emblems whose ink mass grows with tier: `i-tier-starter` (Tab arrow into bar), `i-tier-fast` (double chevrons), `i-tier-workhorse` (horseshoe + 4 nail dots), `i-tier-heavy` (barbell), `i-tier-flagship` (3-hex hive) | `TIER_ICON_IDS` / `TIER_ICON[role]` (`icon-ids.ts`): 16px pill, 20px strip & shop model rows, 48px Benchmark eyebrow (`--fg-strong`); Speed uses `upg-speed` and Weight uses `upg-context` (never `◆`) |

- **Emoji never render raw.** Linux desktops without a colour-emoji font (Omarchy, CI) draw `□` tofu. Reactions render their sprite glyph with an `aria-label` from `reactionAriaLabel`; message text goes through `splitEmojiText` and swaps each emoji segment for its glyph. Every emoji in `src/core/content` is mapped (`reaction-icons.test.ts`); unknown emoji fall back to the neutral `r-emote` glyph, never tofu and never a misleading picture.
- `src/render/**` may not import `src/ui/**` (eslint zones). A render-layer view that needs these helpers either receives the icon id from a ui caller or the helper moves to a shared module in a later wave.
- **Sprite inlining for prototypes:** `file://` pages cannot `<use>` an external sprite, so each prototype inlines a copy between `<!-- icons:begin -->` and `<!-- icons:end -->`. The sprite root uses `width="0" height="0" hidden` plus a `svg[hidden]` rule, so it stays CSP-safe.

## Brand ("The LGTM Key")

- **Concept:** The logo is the button you press a thousand times — the dock's extruded, ink-edged mint keycap seen head-on, stamped with one heavy `✓`. No terminal `>_` emoticon.
- **Two tiers, one object:**
  - **Mark (`≤ 64px`):** keycap + heavy `✓` only (`src/ui/icons.svg#i-lgtm-mark` on a 24px grid; `design/brand/favicon.svg` on a pixel-snapped 32px grid for 16px and 32px tabs).
  - **Emblem (`≥ 96px`):** the same keycap with the `✓` shifted up and a constructed monoline `LGTM` sub-legend below it (`design/brand/{app,icon-maskable,emblem}.svg` on a 512px grid; maskable geometry stays inside the 80% safe-zone circle, max radius 199.3 ≤ 204.8).
- **Wordmark & lockups:** live text `LGTM` in IBM Plex Mono 700 (`--font-display`, `letter-spacing: 0.01em`, `--fg-strong` — never green, so it never competes with `$`). Horizontal lockup: mark + `--space-2` + `--fs-lg` wordmark. Hero lockup (OG card): tilted emblem (`-6deg`) + `+$2` payoff + `LGTM` wordmark + tagline `Prompt, review, ship to prod.`
- **Palette (mapped 1:1 to `tokens.css`, no new tokens):**

| Role | Static assets (PNG/ICO/SVG) | In-game sprite (`#i-lgtm-mark`) | Dark | Light |
| --- | --- | --- | --- | --- |
| Ground (tile / full bleed) | `#121317` | n/a | `--bg-surface` `#121317` | n/a (icons use dark ground) |
| Key face | `#8be17a` | `var(--approve)` | `#8be17a` | `#7cd66b` |
| Key side (drop) | `#3f8f35` | `var(--approve-edge)` | `#3f8f35` | `#2f7a26` |
| Key edge (outline) | `#030304` | `var(--edge)` | `#030304` | `#2a2e37` |
| Legend (`✓`, `LGTM`) | `#0a1f0c` | `var(--approve-ink)` | `#0a1f0c` | `#0a1f0c` |
| Bevel highlight (`≥ 96px`) | `#c6f6bb` | unused | static assets only | n/a |
| Splash / page ground | `#0d0e11` | n/a | `--bg-app` | `#ffffff` |

- **Forced colors:** `.brand-mark` (`header-view.ts`, `help-modal.ts`, `ending-credits.ts`) sets `forced-color-adjust: none` and maps face → `Canvas`, edge/side/check → `CanvasText` in `src/ui/styles/forced-colors.css`.
- **Do / Don't:** Keep the mark non-interactive and still (no ambient brand animation). Never recolour the key, outline the wordmark, add `>_`, or cram `LGTM` into the 24px/32px marks.
- **Asset pipeline:** Masters live in `design/brand/` (`app.svg`, `icon-maskable.svg`, `emblem.svg`, `favicon.svg`, `og-card.html`). **`npm run brand` (`tools/brand/render-brand.ts`) regenerates every PNG, `public/favicon.ico` (16+32), and copies `public/icons/{app,favicon}.svg` deterministically via pinned Playwright Chromium — never hand-edit PNGs.** `tools/brand-assets.test.ts` enforces dimensions, RGB/RGBA colour types, ICO entries, manifest icon resolution, and master SVG parity on every `npm run check`.

## 10. Accessibility checklist (applies to prototypes and the real shell)

- Semantic elements only: `button`, `a`, `nav`, `header`, `main`, `section`, lists, `role="tablist"` / `tab` for currency tabs. **No clickable divs.**
- Every tappable thing is ≥ 44×44. Visually compact controls (price buttons, reaction chips, `.btn-sm.hit`) extend their hit area with a transparent `::before`.
- Icon-only buttons have `aria-label`. Decorative SVG/emoji is `aria-hidden`. Badge counts are spelled out in labels ("12 unread").
- Every state has a non-colour cue (see §1.5).
- The focus ring is visible on every surface (≥ 3:1).
- `kbd` hints (`R` / `L` / `C` / `Space`) appear only under `(hover: hover) and (pointer: fine)`.

## 11. Prototype index

| Page | Shows |
| --- | --- |
| [`index.html`](../design/index.html) | Prototype list, dark/light swatches, type scale, syntax sample in both themes |
| [`phone-layout.html`](../design/phone-layout.html) | Full phone screen. At 1280: Game │ Upgrades │ Squawk panes |
| [`editor-hunks.html`](../design/editor-hunks.html) | Accepted summary rows + commit row · reviewing · bug found (pre-dock mock) |
| [`pipeline-conveyor.html`](../design/pipeline-conveyor.html) | Pipeline strip with a bounced PR, Review Queue drawer, PR board |
| [`squawk.html`](../design/squawk.html) | Channels, #incidents feed (historic v2 prototype; the app now uses channel tabs + the Notification Slot) |
| [`upgrades.html`](../design/upgrades.html) | Upgrade sheet + 360px stress test (`1.23e21`, `99+`, large text) |

Screenshots: `design/screenshots/<page>-390x844.png` and `<page>-1280x800.png` (390 rendered as a touch device, so kbd hints are hidden).
