---
name: IssueDispatcher
description: Turn Gitea issues into autonomous Claude Code work.
colors:
  navy: "#0B1726"
  navy-2: "#14263B"
  dispatch-blue: "#2678FF"
  dispatch-blue-strong: "#1D63D6"
  dispatch-blue-strong-hover: "#1A56BB"
  signal-cyan: "#13BFE8"
  signal-cyan-text: "#08708A"
  motion-purple: "#6A2BFF"
  review-purple-text: "#5B2AD6"
  branch-green: "#45A52F"
  branch-green-text: "#2B721C"
  flare-orange: "#FF5A36"
  flare-orange-text: "#B8330F"
  flare-orange-soft: "#FF8A70"
  slate-muted: "#708096"
  muted-text: "#5B6A80"
  paper: "#F5F8FC"
  surface: "#FFFFFF"
  surface-2: "#EEF3F9"
  border: "#D9E1EC"
  rail-text: "#C9D6E6"
  log-text: "#D5E1EF"
  white: "#FFFFFF"
  dark-bg: "#0E1A2B"
  dark-surface-2: "#1B3049"
  dark-border: "#253D5A"
  dark-text: "#E8EEF6"
  dark-muted: "#8EA0B7"
  dark-rail: "#08111D"
  dark-link: "#5C9BFF"
  dark-cyan-text: "#4FD0F0"
  dark-purple-text: "#B294FF"
  dark-green-text: "#6FCF56"
typography:
  page-title:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "22px"
    fontWeight: 800
  section-title:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 700
  tile-value:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "26px"
    fontWeight: 800
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    letterSpacing: "0.04em"
  table-head:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    letterSpacing: "0.03em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
rounded:
  control: "8px"
  card: "10px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  card: "16px 18px"
  view: "28px 32px 48px"
  view-mobile: "20px 16px 40px"
components:
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  button-primary:
    backgroundColor: "{colors.dispatch-blue-strong}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  button-primary-hover:
    backgroundColor: "{colors.dispatch-blue-strong-hover}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.flare-orange-text}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.control}"
    padding: "6px 9px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.card}"
    padding: "{spacing.card}"
  pill:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.navy}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "1px 9px"
  pill-active:
    textColor: "{colors.signal-cyan-text}"
    rounded: "{rounded.pill}"
  pill-review:
    textColor: "{colors.review-purple-text}"
    rounded: "{rounded.pill}"
  pill-ok:
    textColor: "{colors.branch-green-text}"
    rounded: "{rounded.pill}"
  pill-warn:
    textColor: "{colors.flare-orange-text}"
    rounded: "{rounded.pill}"
  nav-item:
    textColor: "{colors.rail-text}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  nav-item-active:
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  log-panel:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.log-text}"
    typography: "{typography.mono}"
    rounded: "{rounded.card}"
  toast:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.white}"
    rounded: "{rounded.card}"
    padding: "10px 16px"
  toast-error:
    backgroundColor: "{colors.flare-orange-text}"
    textColor: "{colors.white}"
    rounded: "{rounded.card}"
    padding: "10px 16px"
---

# Design System: IssueDispatcher

## Overview

**Creative North Star: "The Control Room"**

The dashboard is a calm operations console for a bot that works unattended. A
dark navy rail is the fixed anchor on the left. Everything to its right is
quiet: pale paper in light mode, deep navy in dark, plain cards, small muted
labels. Colour appears only when something has a state to report, so a glance
at the page answers whether the bot is healthy, busy, waiting on review, or in
trouble, and the operator can leave.

The brand's energy (the cyan → blue → purple motion gradient from the mark) is
held back for the few places that mean _something is moving_: the active nav
item and the bars that measure spend. Machine identifiers such as config keys,
branches, logs and code are set in monospace so they read as data, not prose.
The logged-out landing page is the one moment of atmosphere: navy in both
themes, with a soft blue glow behind the logo.

**Key Characteristics:**

- A navy rail that never changes with the theme.
- Quiet surfaces; colour is reserved for state.
- The brand gradient means motion and appears nowhere else.
- Monospace for anything a machine wrote or reads.
- Light and dark themes follow `prefers-color-scheme`, with no toggle.
- Self-contained: no webfonts, CDNs or external assets under the strict CSP.

## Colors

A navy-and-paper base with one primary blue and a small state vocabulary drawn
from the brand mark.

### Primary

- **Dispatch Blue** (#2678FF): the brand blue, used as a fill and border:
  chart bars, button hover borders, the dashboard-source badge outline.
- **Dispatch Blue Strong** (#1D63D6, hover #1A56BB): primary button fill
  (white text clears 4.5:1) and, in light mode, link text and the config
  "changed" dot. Dark mode links use #5C9BFF.

### Secondary

- **Signal Cyan** (#13BFE8): "active", meaning working or running pills, the
  active nav bar, chart-bar hover and info log levels; the focus ring on navy
  and in dark mode. As text it uses #08708A in light mode (also the light-mode
  focus ring) and #4FD0F0 in dark mode.
- **Motion Purple** (#6A2BFF): the end of the motion gradient. As a state it
  means "waiting on someone else": in review, rate-limited, aborted (text
  #5B2AD6 light, #B294FF dark).

### Tertiary

- **Branch Green** (#45A52F): success, done, healthy, and the health dot when
  OK. As text: #2B721C light, #6FCF56 dark.
- **Flare Orange** (#FF5A36): warnings, errors, blocked, timeouts, danger
  button borders, banner tints and the unhealthy dot. As text: #B8330F light
  (also the error toast fill), #FF8A70 dark and on the navy landing page.

### Neutral

- **Navy** (#0B1726): the rail, the log panel and toasts; body text in light
  mode.
- **Navy 2** (#14263B): card surface in dark mode.
- **Paper** (#F5F8FC): page background in light mode, with **Surface**
  (#FFFFFF) cards, **Surface 2** (#EEF3F9) for neutral pills and bar tracks,
  and **Border** (#D9E1EC) hairlines.
- **Slate Muted** (#708096): the brand's secondary grey. Light-mode muted text
  uses the darker #5B6A80 (labels, help text, secondary values); muted text
  on the navy rail uses #8EA0B7.
- **Rail Text** (#C9D6E6): nav and footer text on the rail and landing page.
- **Dark theme:** background #0E1A2B, surface 2 #1B3049, border #253D5A, text
  #E8EEF6, muted #8EA0B7, rail #08111D.

### Named Rules

**The Colour-Is-State Rule.** A hue appears only to report a state: cyan for
active, purple for waiting, green for OK, orange for trouble. Neutral content
stays navy, slate or paper.

**The Gradient Means Motion Rule.** The cyan → blue → purple gradient appears
only on the active nav item and on bar fills. It is never a background, a
button or decoration.

**The Sparing Flare Rule.** Orange means something needs a human. If orange is
on the page, there is a real problem.

**The Fill-Versus-Text Rule.** Brand hues are fills, borders, bars and tints.
Anything set as text uses that hue's theme text cut, which clears WCAG AA
4.5:1 on cards and on its own pill tint. Never set the raw brand hex as small
text.

## Typography

**UI Font:** Inter (falling back to `ui-sans-serif`, `system-ui`, Segoe UI,
Roboto). It is set heavy for headings and numbers and plain for everything else.

**Mono Font:** JetBrains Mono (falling back to `ui-monospace`, SFMono-Regular,
Menlo, Consolas). Used for config keys, code, logs, the config JSON editor and
error detail rows.

No font files are loaded, because the CSP allows only this origin. Inter and
JetBrains Mono render when installed locally; otherwise the system stack
stands in.

### Hierarchy

- **Page title** (800, 22px): one per page, in the page head.
- **Section title** (700, 16px): card headings.
- **Tile value** (800, 26px): the headline number in a stat tile.
- **Body** (400, 14px, line height 1.5): everything else.
- **Label** (600, 12px, uppercase, 0.04em tracking): tile labels and pills.
  Table headers use the same cut at 0.03em tracking.
- **Mono** (12px): logs, editors and detail rows. Inline `code` is set at
  0.92em.

Numeric table columns use `tabular-nums` and are right-aligned.

## Layout

- **Shell:** a 220px sticky rail beside a fluid content column
  (`minmax(0, 1fr)`, so wide tables scroll inside their card instead of
  widening the page). Content is capped at 1280px, with 28px top and 32px side
  padding.
- **Grids:** stat tiles use `repeat(auto-fit, minmax(170px, 1fr))`. Paired
  cards use `repeat(auto-fit, minmax(380px, 1fr))`. Both have 16px gaps.
- **Rhythm:** 8px between inline items, 12px between heads and banners, 16px
  between cards and grids. Cards are padded 16px × 18px.
- **Breakpoint (820px):** the rail becomes a top bar. Logo, nav and session
  controls wrap, nav moves to its own row, paired grids stack, config rows go
  single-column, and view padding drops to 20px × 16px.
- **Config rows:** a two-column grid (`minmax(200px, 1fr)` key and help,
  `minmax(220px, 1.3fr)` control) separated by hairlines.

## Elevation & Depth

The base is tonal: page, surface and surface-2 steps separated by 1px borders.
That layering stays.

**Lightly lifted cards.** Cards carry a soft ambient shadow (`--shadow-card`)
so they sit just above the page: `0 1px 2px rgba(11, 23, 38, 0.06), 0 4px
12px rgba(11, 23, 38, 0.05)` in light mode, and
`0 1px 2px rgba(0, 0, 0, 0.3), 0 4px 12px rgba(0, 0, 0, 0.2)` in dark mode. The
1px border stays along with the shadow.

### Shadow Vocabulary

- **Card ambient** (`--shadow-card`, above): resting cards and tiles.
- **Float** (`0 8px 24px rgba(11, 23, 38, 0.18)`): the sticky config save bar.
- **Toast** (`0 8px 24px rgba(11, 23, 38, 0.3)`): the toast, the highest layer.
- **State ring** (`0 0 0 3px` of the state colour at 25%): the health dot.
- **Rail marker** (`inset 3px 0 0` signal cyan): the active nav item.

**The Two Heights Rule.** There are only resting surfaces (cards) and floating
ones (save bar, toast, dialog). Nothing in between, and nothing lifts on hover.

## Shapes

- **Controls** (8px): buttons, inputs, selects and nav items.
- **Containers** (10px): cards, banners, dialogs, the log panel, the save bar
  and the toast.
- **Pills and bars** (full): status pills, source badges, bar tracks and fills.
- **Dots** (circle, 9px): the health indicator.

Borders are 1px throughout. The only heavier line is the 3px cyan inset that
marks the active nav item.

## Components

### Buttons

Compact and firm (600 weight, 6px × 12px, 8px radius).

- **Default:** surface fill with a hairline border. On hover the border turns
  Dispatch Blue.
- **Primary:** Dispatch Blue Strong fill and border, white text; hover
  darkens to #1A56BB.
- **Danger:** Flare Orange border with the orange text cut; hover adds an 8%
  orange wash.
- **Active:** every enabled button presses down 1px.
- **Ghost:** transparent fill.
- **On the rail:** transparent, with rail text and a white 18% border.
- **Disabled:** 50% opacity, `not-allowed` cursor.
- **Focus-visible:** 2px `--focus` outline, offset 1px: #08708A on light
  surfaces, Signal Cyan on navy (rail, landing) and in dark mode.

### Inputs and selects

Surface fill, hairline border, 8px radius, 6px × 9px padding. Focus gets the
2px `--focus` outline. Textareas are monospace 12px, full width, at least
180px tall. Checkboxes are 18px and take Dispatch Blue through
`accent-color`.

### Cards and stat tiles

The basic container: surface fill, 1px border, 10px radius, 16px × 18px
padding. A tile stacks an uppercase label, a 26px/800 value and a muted 12px
sub-line.

### Status pills

Full radius, 1px × 9px, 12px/600, no wrap. The tint is the state colour at
14–16% alpha behind the state colour as text: green for ok/done/success,
orange for error/blocked/timeout/fatal, purple for in-review/rate-limited/
aborted, cyan for working/running/info. Neutral pills sit on surface 2, and
debug/trace pills use muted text.

### Source badges

Outlined pills (11px, 1px border) that show where a config value comes from.
The default is muted. The dashboard source is blue, the env source is cyan.

### Banners

A full-width notice with a 10px radius, 10px × 14px padding and a 1px tinted
border. Warning: orange at 10% fill and 45% border. Info: blue at 10% fill and
40% border. Actions sit at the end of the row.

### Navigation rail

Rail-text items, 8px × 12px, weight 500, with a white 6% hover wash.

**Active:** a cyan → blue gradient wash (18% → 12%), white text and the 3px
cyan inset marker. The footer holds the health dot, session links and the rail
buttons.

### Tables

Full width with collapsed borders and 7px × 10px cells over hairline rows.
Headers use the uppercase muted cut. Cells don't wrap by default; `.wrap`
cells break anywhere (16ch minimum). Error detail rows are orange monospace.

### Config field row

A key (monospace, 600) with help text beside its control. A changed field adds
a blue "•" after the key. Unsaved changes bring up the sticky save bar: a
surface panel with a blue border, the float shadow, and the actions on the
right.

### Charts

Inline SVG daily bars in Dispatch Blue, turning cyan on hover, with muted
11px axes and hairline grid lines. Horizontal cost bars are 8px full-radius
tracks on surface 2, filled with the motion gradient.

### Log panel (signature)

A terminal set into the page: navy in both themes, monospace 12px, with
timestamp, level and message columns (90px / 56px / 1fr). Levels: cyan for
info, orange for warn and error, muted slate for debug. Rows get a faint white
wash on hover.

### Dialog and toast

The dialog is a native `<dialog>` on the surface, at most 420px wide, over a
navy 60% backdrop. The toast is navy with white text, fixed bottom-right with
the toast shadow, and turns the darker orange (#B8330F) for failures.

### Landing page

Navy in both themes, with a radial blue glow (18%) behind a 300px stacked
logo. A single translucent token field sits beside a primary button. Footer
links use rail text and turn white on hover.

## Do's and Don'ts

### Do:

- **Do** take colour from the brand tokens (`var(--id-*)`) through the theme
  aliases (`--bg`, `--surface`, `--accent`, `--ok`, `--warn`) so both themes
  follow automatically.
- **Do** keep the rail, the log panel and the landing page navy in both themes.
- **Do** put state on a pill or a dot using the four state hues, at 14–16%
  tint behind the state colour as text.
- **Do** set config keys, branches, logs and code in the mono stack.
- **Do** give every interactive element the 2px `--focus` outline.
- **Do** colour text through the `*-text` aliases (`--accent-text`,
  `--ok-text`, `--warn-text`, `--info-text`, `--review-text`), never the raw
  brand hue.
- **Do** check every new screen at the 820px breakpoint and on a phone.

### Don't:

- **Don't** load webfonts, icon fonts or anything from a CDN. The CSP forbids
  it.
- **Don't** use the motion gradient on buttons, backgrounds or headings.
- **Don't** add a new hue for a new state. Map it onto cyan, purple, green or
  orange.
- **Don't** use orange for emphasis or decoration.
- **Don't** lift elements on hover or add shadow heights beyond resting and
  floating.
- **Don't** hand-edit files under `assets/brand/` outside `src/`. Rebuild with
  `assets/brand/build.py`.
