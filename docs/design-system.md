# LGTM: Design System (Phase 0, v2)

The visual language for LGTM. **Tokens** live in [`src/ui/tokens.css`](../src/ui/tokens.css), and that file is the single source of truth. **Static prototypes** live in [`design/`](../design/index.html) and use only those tokens. **Screenshots** are in [`design/screenshots/`](../design/screenshots/).

> Prototypes are static HTML/CSS: no game logic, no JS, no external URLs. They show *layout and states*, not behaviour. Component CSS lives in `design/proto.css`. It is a reference for the shell lane, not production code.

**v2 direction ("think Zed or Linear").** Graphite surfaces, 1px translucent hairlines, and one indigo accent used sparingly. v2 drops everything that read as loud: the green left rails on accepted hunks, the swipe-reveal gutter (and, since the Clicker Dock, swipe gestures entirely), the coloured PR/stage card stripes, the boxed `LGTM` stamp and the neon `✓ LGTM` pill, the bone keycap and the petrol Squawk sidebar.

## 1. Principles

1. **Quiet chrome, loud content.** Surfaces are near-neutral graphite (light theme: neutral paper). Chrome is achromatic. Colour is reserved for code (syntax), money/rates, and the single accent.
2. **Flat panes, hairline splits.** Panes go edge to edge and are separated by 1px translucent hairlines (`--border-subtle` / `--border` / `--border-strong` = 7% / 11% / 18% white in dark). **No boxes inside boxes, and no coloured edge stripes or rails anywhere.** Borders are drawn as `box-shadow: inset 0 0 0 1px …` so they never change layout.
3. **One accent, used sparingly.** `--accent` (indigo) marks focus, the active tab, the actionable PR, unread mentions and exactly one filled button per region (the Clicker Dock primary in the Game column, Next Buy in Upgrades). Everything else is grey.
4. **The editor is the stage.** It takes ~50% of the phone viewport, and its canvas (`--bg-editor`) is a step *darker* than the chrome panes around it. Nothing covers the active hunk or the Clicker Dock.
5. **Never colour alone.** Every state has a glyph, a sign or a label too: diff `+`/`−`, ✓ on accepted rows, ✗ + "Fix" on bounced PRs, flame + amber wash for Bug Sense, lock + "Locked", progress hairline + ETA for "saving up", `@` in mention pills. Status colours (sage / rose / amber / steel blue) are desaturated so they never shout.
6. **Thumb-first.** Primary actions sit in the bottom ~40% of a phone. Every tappable element is ≥ `--touch-min` (44px). Compact visuals (price buttons, reaction chips, small buttons with `.hit`) keep a 44px hit area through a transparent `::before`.
7. **Original parody, not pastiche.** Squawk is an original chat app: graphite like the rest of LGTM, with a yellow parrot mark as its only brand colour. Quill is a feather, not anyone's logo.

## 2. Token architecture

```
tokens.css
 1. Theme-independent scales   :root            fonts, type sizes, space, radii, hairline, touch, layout, z, motion
 2. Dark literals              :root, [data-theme="dark"]   semantic colour tokens as literal values + elevation
 3. Light literals             [data-theme="light"]          same names, literal values + elevation
 4. Semantic aliases           :root, [data-theme], [data-text-scale]   var()-derived tokens
 5. Reduced motion             @media (prefers-reduced-motion) + [data-reduced-motion="true"]
 6. Large text                 [data-text-scale="large"]
 7. Wide screens               @media (min-width: 64rem)
```

- **v2 change:** there is no raw palette scale any more (`--ink-*` is gone). Sections 2 and 3 declare the *semantic* tokens (`--bg-*`, `--fg-*`, `--accent*`, `--syn-*` …) directly as literals. A theme is just a different set of literal values for the same names.
- **Why section 4 exists.** A custom property whose value is `var(--x)` resolves *where it is declared*. If an alias were declared only on `:root`, a `[data-theme="light"]` subtree would inherit the already-resolved dark value. Redeclaring the aliases on every theme/scale hook makes them re-resolve inside any themed subtree. That is what lets `design/index.html` show dark and light side by side, and what lets a future settings card theme one region.
- **Rule:** sections 2 and 3 hold literals only, and anything that is a `var()` goes in section 4.

**Hooks**, set by the shell on `<html>`. All of them also work on any subtree.

| Attribute | Values | Effect |
| --- | --- | --- |
| `data-theme` | `dark` (default, also when absent) · `light` | Swaps every colour + elevation token |
| `data-reduced-motion` | `true` | Same as the OS media query: durations → 0, `--motion-scale` → 0, `--shake-amp` → 0 |
| `data-text-scale` | `large` | `--text-scale: 1.15`; taller hunk lines, summary rows and header row 2 |
| `data-mode` | `flow` · `incident` | Screen-wide moods (Flow State scrim; incident frame + breathing) |

Components read **semantic** tokens only.

## 3. Token families

### 3.1 Typography

- `--font-sans`: Inter / Inter Variable when installed locally, then `system-ui`, SF, Segoe UI, Roboto, Noto Sans, DejaVu Sans.
- `--font-mono`: JetBrains Mono / Zed Mono when installed, then `ui-monospace`, SF Mono, Cascadia Code, Roboto Mono, Menlo, Consolas, DejaVu Sans Mono.
- `--font-emoji`: platform emoji fonts.
- **No web fonts and no network.** The screenshots in `design/screenshots/` were rendered on a machine with only DejaVu installed, so they show the fallback faces (and no colour emoji); on a Mac or a phone the stacks pick up SF / Inter / JetBrains Mono.
- `--font-num-variant: tabular-nums slashed-zero` goes on every counter, rate, timer, price and hash, so numbers never jitter as they tick.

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
- Weights: 400 / 500 / 600 / 700. Titles and the balance use `--tracking-tight` (−0.011em); small uppercase labels use `--tracking-caps` (0.04em).

### 3.2 Colour

| Family | Key tokens | Notes |
| --- | --- | --- |
| Surfaces | `--bg-sunken` `#09090b`, `--bg-app` / `--bg-editor` `#0d0e11`, `--bg-editor-active` `#111217`, `--bg-surface` `#121317`, `--bg-raised` `#181a20`, `--bg-hover`, `--bg-selected`, `--bg-scrim` | Tiny steps. Separation comes from hairlines, not fills. Light: `#ffffff` app/editor/raised, `#f7f8f9` surface, `#eff1f4` sunken. |
| Hairlines | `--border-subtle` / `--border` / `--border-strong` | Translucent: `rgb(255 255 255 / .07 / .11 / .18)` dark, `rgb(16 22 35 / .07 / .11 / .2)` light. Pane splits use `-subtle`; control rings use `--border`/`-strong`. |
| Text | `--fg-strong`, `--fg`, `--fg-muted`, `--fg-subtle`, `--fg-on-accent` | All four text steps are ≥ 4.5:1 on every surface (v2 raised `--fg-subtle` so it can carry meta text). |
| Accent | `--accent` `#8790f5` (text/icons), `--accent-fill` `#5e6ad2` (filled buttons), `--accent-fill-hover`, `--accent-bg`, `--accent-border`, `--focus-ring` | Light: `--accent` `#4f5ac0`, same fill. The only saturated UI colour. |
| Status | `--ok` sage `#52b788`, `--danger` rose `#e5777c`, `--sense` amber `#d6a24e`, `--info` steel `#6fa8e6`, each with `-bg` / `-border` | Desaturated; always paired with a glyph or label. `--ok` is no longer "the LGTM colour"; it marks pass / shipped / income. |
| Currencies | `--cur-usd`, `--cur-tokens`, `--cur-xp`, `--cur-lessons`, `--cur-resume` | Each currency also has a glyph: `$`, ◆ token icon, `XP`, book icon, briefcase icon. |
| Editor | `--syn-{text,keyword,function,type,string,number,comment,punct,property,line-no,line-no-active}`, `--diff-{add-bg,add-sign,del-bg,del-fg,del-sign}`, `--sense-{bg,bar,heat}` | A One-Dark-like palette (lilac keywords, blue functions, teal types, green strings, tan numbers, rose properties), every colour ≥ 4.5:1 on the editor and on the add-line wash. Deleted lines are struck through as well as tinted. |
| Dock waiting state | `--cmd-{bg,bg-top,bg-hover,bg-pressed,border,highlight,fg,hint}` | The dock primary goes dark glass in **both** themes while waiting (streaming, refilling, shipping) and fills with indigo. `--cmd-fg` is ≥ 7:1. |
| Desk strip | `--desk-{bg,glow,line,line-strong,fill,top}`, `--laptop-screen`, `--mug`, `--coffee`, `--plant`, `--sky-{day,dusk,night}-{top,bottom}`, `--star`, `--window-light`, `--preview-{bg,chrome,fg,line,accent}` | Low-glare line art. The product preview is a small dark-framed card on the right. |
| Pipeline | `--stage-{ci,review,merge,prod}`, `--test-{pass,fail,pending}` | Stage colour only tints the 12px stage icon; the stage is named by icon + label + position. |
| Squawk | `--sq-brand` (parrot yellow), `--sq-brand-ink`, `--sq-beak`, `--sq-sidebar-{bg,fg,fg-strong,hover,active,border}`, `--sq-main-{bg,fg}`, `--sq-badge-{bg,fg}`, `--sq-mention-bg`, `--sq-link`, `--sq-presence-on`, `--sq-reaction-*`; avatars `--avatar-*` | The sidebar follows the theme (graphite / paper). Unread counts are neutral; mention pills and DM unread use the accent. Mentions get a faint accent wash, **no edge bar**. |
| Banners | `--banner-{bg,fg,border}` | Blurred, raised glass over the desk strip. |
| Flow State | `--flow`, `--flow-{bg,glow,ink,scrim}` | Warm and calm. |
| Chaos / incident | `--incident`, `--incident-{bg,fg,frame,hazard}` | A 1.5px static frame, a 3px hazard stripe along the banner's **top** edge, 0.2 Hz breathing, never a flash. |

Removed in v2: `--ink-*`, `--key-*` (→ `--cmd-*`), `--belt*`, `--pr-card-*`, `--desk-wall` / `--desk-wood` / `--lamp-glow` / `--laptop-body` / `--laptop-code`, `--sq-mention-bar`, `--ok-strong`, `--danger-strong`. No `src/` code consumed them yet.

### 3.3 Space, radii, hairlines, elevation

- **Space** (4px grid): `--space-px`, `0-5` (2), `1` (4), `1-5` (6), `2` (8), `2-5` (10), `3` (12), `4` (16), `5` (20), `6` (24), `8` (32), `10` (40), `12` (48).
- **Radii** (tight and quiet; panes themselves are square):
  - `--radius-xs` 3px: code chips, kbd, tiny pills.
  - `-sm` 5px: buttons, status chips.
  - `-md` 8px: the Clicker Dock buttons, popovers, specimen frames.
  - `-lg` 12px: push banners, sheets, device frames.
  - `-pill`.
- **Hairline:** `--hairline: 1px`. Every pane split is exactly this.
- **Elevation:** `--elev-0…4`, plus `--drop-shadow`. Used only for things that float (banners, the preview card, sheets, the Clicker Dock primary); panes never get shadows.

### 3.4 Touch & layout

| Token | Value | Use |
| --- | --- | --- |
| `--touch-min` | **44px** | Every tappable thing (WCAG 2.5.5 / platform minimum) |
| `--touch-comfy` | 48px | Primary icon buttons |
| `--touch-hero` | 52px | Hero buttons in dialogs (`.v1-choice`) |
| `--touch-dock` | max(56px, 3.5rem) | Clicker Dock primary + secondary |
| `--hunk-line-h` | 22px (26px large) | Streaming / active hunk lines (not tappable) |
| `--hunk-row-h` | 28px (32px large) | A collapsed accepted hunk (one summary row) |
| `--hunk-line-h-review` | = `--touch-min` | Reviewing: each line is a button |
| `--header-row1-h` / `--header-row2-h` | 48px / 28px (32px large) | Two-row header; row 1 is also the desktop pane-header height, so all three pane headers align |
| `--tabstrip-h` | 44px | Editor tab strip (holds the 44px Flow mug) |
| `--desk-h` | 88px (104px wide) | Desk + preview strip |
| `--banner-zone-h` | = `--desk-h` | See §6 |
| `--tabbar-h` | 56px | Bottom tabs |
| `--editor-gutter-w` | 44px | Line numbers + Bug Sense marker |
| `--page-gutter` | 12px (16px wide) | Side padding |

### 3.5 Z-index layers

| Layer | z | Contents |
| --- | --- | --- |
| `--z-desk` | 10 | Desk + preview strip |
| `--z-editor` / `--z-pipeline` | 20 | Editor, pipeline |
| `--z-flow-scrim` | 25 | Flow State dimming… |
| `--z-flow-lift` | 26 | …except the editor + Clicker Dock, lifted above it |
| `--z-header` | 30 | Two-row header |
| `--z-thumb` | 40 | Quick-buy, Clicker Dock, tabs |
| `--z-sheet` | 50 | Tab sheets, Review Queue drawer |
| `--z-banner` | 60 | Push banners (inside the desk strip, clipped to it) |
| `--z-fx` | 70 | Confetti / particles (`pointer-events: none`) |
| `--z-incident-frame` | 75 | Static incident border (`pointer-events: none`) |
| `--z-modal` | 80 | Minigames, dialogs |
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

- **Hairlines are decorative on purpose.** No control relies on its border to be identified: buttons carry a text label or an icon with an `aria-label`, and selected/active states add a glyph, weight or the accent underline. Focus is always the ≥ 3:1 ring.
- When you change any colour, re-run the checker (a small luminance script over the pairs above). It isn't committed; the core lane may want it as a unit test over `tokens.css`.
- `@media (forced-colors: active)` is supported in `proto.css`. Hairlines become `ButtonText`, the primary button / accent badges / Prompt glyph tile use `Highlight`, selected states get an outline, and state stays legible through icons and labels.

## 5. Breakpoints & test matrix

| Viewport | Represents | Layout |
| --- | --- | --- |
| **360×800** | Small Android | Single column. Header row 2 drops the "Tokens" word (`@container hdr`), and under pressure the meter bar shrinks first: labels and numbers never truncate. Quick-buy names ellipsize; **prices never do**. |
| **390×844** (+ large text) | iPhone / reference phone | Single column: header (2 rows) · desk strip · editor (~50%) · pipeline strip · quick-buy · Clicker Dock · tabs. |
| **700×800** | Small tablet / foldable | Single column, capped at `--main-col-max`. Squawk goes two-pane at ≥ 48rem. |
| **1280×800** | Desktop / landscape tablet | ≥ 64rem: three flat panes, **Game │ Upgrades │ Squawk**, split by continuous 1px vertical hairlines, with aligned 48px pane headers. Tabs hide; their panels are always visible. |

Container-relative behaviour uses `container: hdr / inline-size` (header) and `container: pipe / inline-size` (pipeline: per-test ticks appear at ≥ 30rem), so the same rules hold inside device frames and side panes.

## 6. Layering & banner placement

```
┌──────────────────────────┐
│ header (2 rows)           │ z 30
├──────────────────────────┤ ┐
│ desk + preview strip      │ │ .banner-zone lives INSIDE .desk:
│   ┌ push banner ───────┐  │ │ position: absolute; inset: 0;
│   └────────────────────┘  │ │ overflow: clip; z 60
├──────────────────────────┤ ┘
│ editor (active hunk)      │ ← never covered
│ pipeline                  │
│ quick-buy · PROMPT BAR    │ ← never covered
│ tabs                      │
└──────────────────────────┘
```

- v2 moves `.banner-zone` **into** `.desk` as an absolutely positioned, clipped overlay. Its height is `--banner-zone-h` (= `--desk-h`), so the editor, the active hunk and the Clicker Dock are physically unreachable by a banner.
- **Calm:** ≤ 1 banner per ~20s. Low-priority chatter goes straight into the channel unread count, not a banner.
- **Stacked chaos:**
  - Only incidents and bosses may stack.
  - Show at most 1 full banner + 2 peeks; the banner's corner shows the new-message count (`+47`).
  - Everything stays inside the desk strip.
- **DM decision banners** carry their own 44px actions (*Review +XP* / *LGTM*), so they never need to open a sheet over the editor.
- **Active hunk stays in view.** `.hunks` uses `scroll-snap-type: y proximity` and the active hunk has `scroll-snap-align: end`, so on short screens the editor settles with the diff in view (the dock below is fixed). Accepted hunks collapse to 28px summary rows and scroll off the top. The shell should also call `scrollIntoView({ block: "nearest" })` when a new hunk becomes active.
- Sheets (z 50) slide up from the thumb zone. They can cover the editor because the player summoned them on purpose.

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

## 8. Content rules

- **Upgrade copy (spec §4):**
  - Name ≤ 2 words ("More Servers").
  - Effect ≤ 6 words ("+500 user capacity").
  - The joke goes in an italic flavor line ("The cloud is someone else's computer.").
  - Tags: ☆ *Changes play*, ☆ *New*, a lock icon + Act N.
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
  `Prompt Code` → `Writing code…` (progress fill) → `LGTM` (`+$X · Ship fast`, the live click bounty) /
  `Looks Clean` while reviewing → `Commit & Open PR` (one click commits and, when that completes the
  ticket and the pipeline has room, opens the PR) or `Commit (X/Y)` → `Merge PR #N` / `Deploy` / `Approve`
  / `Run CI` / `Fix PR #N` → `Refilling tokens…` (`in m:ss`). Priority: Open PR > Commit > the hunk under
  judgement > a PR waiting on you > writing code; a full pipeline swaps Open PR for the blocking Merge.
- **Secondary, right beside it:** `Review (+XP)` (`R`) only while a hunk is pending; `Auto-scan` (`S`,
  the skim that `skim_accuracy` improves) while reviewing. Nothing floats inside the code card.
- **Offer chip** above the dock (never pressed by Space): `Get promoted to Act 2` or `Start <Boss>` in
  calm moments. Quick-Buy sits directly above.
- **No gestures.** No swipe, no hold-to-skim, no ghost hand: buttons + Space / R / S only.
- **Ticket header + status strip** (`render/editor-tabstrip.ts`, `render/editor-status.ts`): ticket
  `#N title`, `X/Y` progress, model pill (2+ models) and Flow mug (once charging). Below it, at most one
  calm line, only when relevant: the second-0 tip, the LGTM vs Review lesson (first 2 hunks: "LGTM ships
  fast (+$1) · Review hunts bugs (+XP)"), "Tap the buggy line…" while reviewing, the first-commit nudge,
  or a 5 s ship celebration ("Shipped #1! +2 users, now earning $40/min.").
- **The diff card** is pure, readable TypeScript: file header `+N −M`, 5–8 syntax-highlighted lines at
  `--fs-code-active` / `--hunk-line-h-active`, long lines wrap instead of fading out, and every line is a
  44px button while reviewing. Desktop gives the Game column `1.6fr` of the three panes.
- **Reveal rules** (`ui/disclosure.ts`), with nothing shown at 0:
  - the pipeline stage strip appears only when PRs exist;
  - the Review Queue bar appears only when the queue has items;
  - header users and $/min appear only when non-zero;
  - the model chip appears only with 2 or more unlocked models;
  - the Flow mug appears only once it charges;
  - the Skills (XP) and Practices (L) tabs appear once that currency is earned, and the tab strip hides
    with a single tab;
  - quick-buys show only affordable picks (or the single closest one after the first income);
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
- **Trophies:** a quiet star icon-button in the header appears only after the first achievement or an
  ending. When an ending is reached it opens on its own, showing the ending, "Enter Endless Mode" /
  "Replay The PR" (each only when available), "Ending N/2 unlocked" and all 30 achievements (secret ones
  masked). Esc closes it and returns focus to the star.
- **Agent strip** (in the status strip): Swarm lane badges only with 2 or more lanes. The Quill 3 Reasoning
  "Thinking…" bubble only while core has bubble text; tapping it gives XP.
- **Risk switches** (YOLO Mode, Friday Deploys): at the top of Tools, each appearing only once its unlock
  upgrade is owned.
- **Identity:** the desk preview becomes Claims AI (Act 2) and then Sprout (Act 3). The Squawk workspace
  becomes Sprout after the hop.
- **Toasts vs announcements:** achievements toast (check icon). Boss, ending, layoffs and merge-conflict
  moments are announced and have SFX, but get no toast, because the dialog or dock already carries
  them.
- **Static art** (desk scene, Squawk logo) lives in the precached icon sprite, not in JS. Desk state is
  data attributes on the live `svg` (`data-sky`, `data-coffee`, `data-steam`, `data-mug2`) that CSS
  responds to.

## 9. Icons vs emoji

- **Icons** (UI chrome, state, actions) come from `design/icons.svg`: 24px grid, round strokes (1.75 default, set in CSS), `currentColor`, ids `i-*`. Use them wherever meaning matters: Bug Sense flame, check, ✗, lock, commit, stages, currencies.
- **Emoji** are for *content only*: reactions (🚀 💀 👀), status (🌴), and message text. They render with the platform emoji font (`--font-emoji`). Never rely on an emoji to carry UI state.
- **Sprite inlining:** pages opened via `file://` cannot `<use>` an external sprite, so each prototype inlines a copy between `<!-- icons:begin -->` and `<!-- icons:end -->`. `icons.svg` is the source of truth. The sprite root uses `width="0" height="0" hidden` plus a `svg[hidden]` rule in `proto.css` (the UA `[hidden]` rule only targets HTML elements), so no inline `style` is needed and it stays CSP-safe. In the real app, the shell should import the sprite once (Vite `?raw` → inject at boot) or switch to per-icon components.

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
| [`squawk.html`](../design/squawk.html) | Channels, #incidents feed, 3 push banners clipped to the desk strip |
| [`upgrades.html`](../design/upgrades.html) | Upgrade sheet + 360px stress test (`1.23e21`, `99+`, large text) |

Screenshots: `design/screenshots/<page>-390x844.png` and `<page>-1280x800.png` (390 rendered as a touch device, so kbd hints are hidden).
