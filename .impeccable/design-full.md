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
  border-strong: "#C3CFDF"
  rail-text: "#C9D6E6"
  log-text: "#D5E1EF"
  navy-link: "#8FBCFF"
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
    fontSize: "30px"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  vital-value:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "32px"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  tile-value:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  card-title:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 800
    letterSpacing: "-0.015em"
  section-title:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    letterSpacing: "-0.005em"
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  meta:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 600
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
  micro:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "11px"
    fontWeight: 700
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
rounded:
  control: "8px"
  container: "10px"
  lane: "12px"
  card: "14px"
  palette: "16px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  card: "18px 20px"
  view: "28px 32px 56px"
  view-mobile: "16px 16px 56px"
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
  segmented:
    backgroundColor: "{colors.surface-2}"
    rounded: "{rounded.container}"
    padding: "3px"
  segmented-item-on:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    typography: "{typography.meta}"
    rounded: "7px"
    padding: "4px 11px"
  nav-item:
    textColor: "{colors.rail-text}"
    rounded: "9px"
    padding: "8px 12px"
  nav-item-active:
    textColor: "{colors.white}"
    rounded: "9px"
    padding: "8px 12px"
  deck:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.dark-text}"
    padding: "26px 32px 28px"
  vital:
    textColor: "{colors.white}"
    typography: "{typography.vital-value}"
    padding: "14px 18px"
  lane:
    rounded: "{rounded.lane}"
    padding: "6px"
  lane-count:
    textColor: "{colors.white}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "1px 7px"
  lane-count-working:
    backgroundColor: "{colors.signal-cyan}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
  lane-count-review:
    backgroundColor: "{colors.motion-purple}"
    textColor: "{colors.white}"
    rounded: "{rounded.pill}"
  lane-count-blocked:
    backgroundColor: "{colors.flare-orange}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
  board-card:
    backgroundColor: "{colors.navy-2}"
    textColor: "{colors.white}"
    rounded: "{rounded.container}"
    padding: "11px 12px 12px"
  board-stamp-done:
    backgroundColor: "{colors.branch-green-text}"
    textColor: "{colors.white}"
    rounded: "{rounded.container}"
  project-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.card}"
    padding: "{spacing.card}"
  palette:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.palette}"
  palette-item:
    rounded: "9px"
    padding: "8px 10px"
  log-panel:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.log-text}"
    typography: "{typography.mono}"
    rounded: "{rounded.card}"
  toast:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.white}"
    rounded: "{rounded.container}"
    padding: "10px 16px"
  toast-error:
    backgroundColor: "{colors.flare-orange-text}"
    textColor: "{colors.white}"
    rounded: "{rounded.container}"
    padding: "10px 16px"
---

# Design System: IssueDispatcher

## Overview

**Creative North Star: "The Control Room"**

The dashboard is a live dispatch floor for a bot that works unattended. A navy
frame holds it: the rail on the left and, on the Overview, a full-width navy
deck across the top, so the two read as one L-shaped console in both themes.
Inside the deck a one-line vitals strip and a four-lane board show work moving
Up next → Working → In review, with Blocked beside them. Everything below the
deck is quiet: pale paper in light mode, deep navy in dark, plain cards, small
muted labels. Colour appears only when something has a state to report, so a
glance answers whether the bot is healthy, busy, waiting on review, or in
trouble, and the operator can leave.

The brand's energy (the cyan → blue → purple gradient from the mark) now means
_live_: it runs around a card that Claude is working on right now, along the
running segment of an outcome bar, around the active nav item and the palette
selection, and across the deck when a poll lands. Lanes commit to their state
hue. Machine identifiers such as config keys, branches, logs and code are set
in monospace so they read as data, not prose. The logged-out landing page is
the one moment of atmosphere: navy in both themes, with a soft blue glow behind
the logo.

**Key Characteristics:**

- A navy frame (rail, Overview deck, log panel) that never changes with the
  theme.
- Quiet surfaces; colour is reserved for state.
- The brand gradient means live work and appears nowhere else.
- Lanes wear their state hue on the header and count chip.
- Monospace for anything a machine wrote or reads.
- Light and dark themes follow `prefers-color-scheme`, with no toggle.
- Self-contained: Inter and JetBrains Mono are self-hosted; no CDNs or
  external assets under the strict CSP.

## Colors

A navy-and-paper base with one primary blue and a small state vocabulary drawn
from the brand mark.

### Primary

- **Dispatch Blue** (#2678FF): the brand blue, used as a fill and border:
  chart bars, cost-bar fills, button hover borders, the dashboard-source badge
  outline.
- **Dispatch Blue Strong** (#1D63D6, hover #1A56BB): primary button fill
  (white text clears 4.5:1) and, in light mode, link text and the config
  "changed" dot. Dark mode links use #5C9BFF; links on the navy frame use
  **Navy Link** (#8FBCFF).

### Secondary

- **Signal Cyan** (#13BFE8): "active", meaning working or running pills, the
  Working lane, the live dot, chart-bar hover and info log levels; the focus
  ring on navy and in dark mode. As text it uses #08708A in light mode (also
  the light-mode focus ring) and #4FD0F0 in dark mode and on the navy frame.
- **Motion Purple** (#6A2BFF): the end of the live gradient. As a state it
  means "waiting on someone else": in review, rate-limited, aborted (text
  #5B2AD6 light, #B294FF dark and on navy).

### Tertiary

- **Branch Green** (#45A52F): success, done, healthy, and the health dot when
  OK. As text: #2B721C light (also the Done stamp fill), #6FCF56 dark and on
  navy.
- **Flare Orange** (#FF5A36): warnings, errors, blocked, timeouts, danger
  button borders, banner tints and the unhealthy dot. As text: #B8330F light
  (also the error toast fill), #FF8A70 dark and on the navy frame.

### Neutral

- **Navy** (#0B1726): the navy frame (rail, deck, log panel) and toasts; body
  text in light mode.
- **Navy 2** (#14263B): card surface in dark mode and board cards on the deck
  (hover #182D45).
- **Paper** (#F5F8FC): page background in light mode, with **Surface**
  (#FFFFFF) cards, **Surface 2** (#EEF3F9) for neutral pills, tracks and the
  segmented control, **Border** (#D9E1EC) hairlines and **Border Strong**
  (#C3CFDF) for input and card hover.
- **Slate Muted** (#708096): the brand's secondary grey. Light-mode muted text
  uses the darker #5B6A80 (labels, help text, secondary values); muted text
  on the navy frame uses #8EA0B7.
- **Rail Text** (#C9D6E6): nav and footer text on the rail and landing page.
- **Navy-frame lines:** white at 9% for dividers and 16% for card and control
  borders on navy.
- **Dark theme:** background #0E1A2B, surface 2 #1B3049, border #253D5A, text
  #E8EEF6, muted #8EA0B7, and the navy frame deepens to #08111D (deck cards
  #13243A).

### Named Rules

**The Colour-Is-State Rule.** A hue appears only to report a state: cyan for
active, purple for waiting, green for OK, orange for trouble. Neutral content
stays navy, slate or paper.

**The Gradient Means Live Rule.** The cyan → blue → purple gradient marks
running work only: live board cards (an animated conic border plus a flowing
strip along the card foot), live project cards, the running segment of an
outcome bar, the active nav item and the palette selection (as a border, with
an opaque fill behind the text), and the poll sweep. Historical charts and
meters use a solid Dispatch Blue fill. Never on buttons, headings or text.

**The Committed Lanes Rule.** Each board lane commits to its state hue on the
header and count chip: neutral for Up next, cyan for Working, purple for In
review, orange for Blocked. Header text uses the navy-frame text cut; the chip
is the solid brand hue. An empty Blocked lane drops back to neutral.

**The Sparing Flare Rule.** Orange means something needs a human. If orange is
on the page, there is a real problem.

**The Fill-Versus-Text Rule.** Brand hues are fills, borders, bars and tints.
Anything set as text uses that hue's theme text cut, which clears WCAG AA
4.5:1 on cards and on its own pill tint. Never set the raw brand hex as small
text.

## Typography

**UI Font:** Inter, self-hosted as one variable file (weights 100–900). It is
set heavy for headings and numbers and plain for everything else.

**Mono Font:** JetBrains Mono, self-hosted at 400 and 600. Used for config
keys, code, branches, issue numbers, logs, the config JSON editor, run phases
and error detail rows.

Both are served from `/brand/fonts/` (files in `assets/brand/fonts/`, SIL OFL)
with `font-display: swap`, and Inter is preloaded. The fallbacks
(`ui-sans-serif`, `system-ui`, Segoe UI, Roboto; `ui-monospace`,
SFMono-Regular, Menlo, Consolas) only show while the files load.

### Hierarchy

- **Page title** (800, 30px, line height 1.15, -0.02em): one per page, in the
  page head or the deck head. 26px below 820px.
- **Vital value** (800, 32px, -0.03em, tabular): the numbers in the deck's
  vitals strip. 24px below 820px.
- **Tile value** (800, 28px, -0.02em, tabular): the headline number in a stat
  row on Runs & costs and project pages.
- **Card title** (800, 18px, -0.015em): a project card's name; its stat
  values use 18px/750.
- **Section title** (700, 15px): card headings. Lane titles are 700 at 13px.
- **Body** (400, 14px, line height 1.5): everything else. Board card titles
  are 650, clamped to two lines.
- **Meta** (13px): back links, segmented items, chips, "more" links, fact
  labels and day heads; 600 when interactive.
- **Label** (600, 12px, sentence case): stat, vital and table-head labels,
  pills, count chips and sub-lines.
- **Micro** (11px): priority tags and palette group heads at 700; source
  badges, chart axes and `kbd` keys lighter.
- **Mono** (12px): logs, editors and detail rows; branches on board cards are
  11px. Inline `code` is set at 0.92em.

Numbers that change use `tabular-nums`; numeric table columns are also
right-aligned.

## Layout

- **Shell:** a 232px sticky rail beside a fluid content column
  (`minmax(0, 1fr)`, so wide tables scroll inside their card instead of
  widening the page). Content is capped at 1360px, with 28px top, 32px side
  and 56px bottom padding.
- **Deck:** on the Overview the deck bleeds to the rail and the top edge
  (negative margins equal to the view padding) and spans the full width; its
  contents keep the 1360px cap. On a project page it appears inset as a
  14px-radius mini deck.
- **Vitals strip:** five equal columns between navy hairlines, each divided by
  a 1px navy line.
- **Board:** four equal lanes, 14px gaps, top-aligned.
- **Grids:** stat rows use `repeat(auto-fit, minmax(170px, 1fr))` with 1px
  gaps over the border colour. Paired cards use
  `repeat(auto-fit, minmax(min(420px, 100%), 1fr))`; project cards use
  `auto-fill, minmax(min(310px, 100%), 1fr)`.
- **Rhythm:** 8px between inline items, 12px between heads and banners, 16px
  between project cards, 20px between cards and page sections. Cards are padded
  18px × 20px.
- **Breakpoint (1180px):** the board goes to two columns and the vitals to
  three; wide-left and detail grids stack.
- **Breakpoint (820px):** the rail becomes a sticky top bar with a
  horizontally scrolling nav row, view padding drops to 16px, the vitals
  regroup three over two, the board becomes one column with empty lanes
  collapsed, paired grids stack and config rows go single-column.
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

- **Card ambient** (`--shadow-card`, above): resting cards, stat rows,
  project cards and the activity timeline.
- **Float** (`--shadow-float`: `0 8px 24px rgba(11, 23, 38, 0.18)` light,
  `0 12px 32px rgba(0, 0, 0, 0.45)` dark): the sticky config save bar, the
  toast and the command palette.
- **Board card** (`0 2px 6px rgba(0, 0, 0, 0.22)`): cards resting on the navy
  deck. A live card adds `0 6px 18px rgba(19, 191, 232, 0.14)`, a faint cyan
  glow.
- **Segment** (`0 1px 2px rgba(11, 23, 38, 0.12)`): the selected item in a
  segmented control on paper.
- **State ring** (`0 0 0 3px` of the state colour at 25%): the unhealthy
  health dot, a live project dot and a live step node.

**The Two Heights Rule.** There are only resting surfaces (cards, board cards)
and floating ones (save bar, toast, palette, dialog). Nothing in between, and
nothing lifts on hover.

## Shapes

- **Controls** (8px): buttons, inputs and selects. Nav items and palette rows
  are 9px; segmented items 7px inside a 10px track.
- **Containers** (10px): banners, the dialog, the save bar, the toast and
  board cards.
- **Lanes** (12px).
- **Cards** (14px): cards, stat rows, project cards, the mini deck, the
  activity timeline and the log panel.
- **Palette** (16px): the command palette.
- **Pills and bars** (full): status pills, count chips, filter chips, source
  badges, priority tags, tracks, outcome bars and fills.
- **Dots** (circle, 9px; 8px for the live pulse): health and project state.

Borders are 1px throughout. The heavier marks all mean live: the 3px gradient
strip at a running card's foot and the 2px poll sweep along the deck's bottom
edge. A paused queue lane shows an orange diagonal hatch ribbon.

## Components

### Buttons

Compact and firm (600 weight, 6px × 12px, 8px radius, 6px gap for an icon).

- **Default:** surface fill with a hairline border. On hover the border turns
  Dispatch Blue.
- **Primary:** Dispatch Blue Strong fill and border, white text; hover
  darkens to #1A56BB.
- **Danger:** Flare Orange border with the orange text cut; hover adds an 8%
  orange wash.
- **Active:** every enabled button presses down 1px.
- **Ghost:** transparent fill. **On:** blue border and accent text.
- **On the navy frame:** a 6% white fill, a 16% white border and navy text;
  hover turns the border cyan. Danger on navy uses the soft orange cut.
- **Disabled:** 50% opacity, `not-allowed` cursor.
- **Focus-visible:** 2px `--focus` outline, offset 2px: #08708A on light
  surfaces, Signal Cyan on the navy frame and landing and in dark mode.

### Inputs and selects

Surface fill, hairline border, 8px radius, 6px × 9px padding; hover turns the
border to Border Strong. Focus gets the 2px `--focus` outline. Textareas are
monospace 12px, full width, at least 180px tall. Checkboxes are 18px and take
Dispatch Blue through `accent-color`.

### Cards and stat rows

The basic container: surface fill, 1px border, 14px radius, 18px × 20px
padding, ambient shadow. A card head pairs a section title with a "more" link
whose arrow nudges 3px on hover. A stat row joins stats into one bordered strip
divided by 1px lines; each stat stacks a 12px label, a 28px/800 value and a
muted 12px sub-line.

### Status pills

Full radius, 1px × 9px, 12px/600, no wrap. The tint is the state colour at
14–16% alpha behind the state colour as text: green for ok/done/success,
orange for error/blocked/timeout/fatal, purple for in-review/rate-limited/
aborted, cyan for working/running/info. Neutral pills sit on surface 2, and
debug/trace pills use muted text.

### Segmented control and chips

A segmented control (Board / List, period pickers) is a 3px-padded surface-2
track with a 10px radius; items are 13px/600 muted, and the selected item is a
surface tile with the segment shadow. On the deck the track is a 5% white wash
and the selected item a 12% white tile with white text. Filter chips are full
pills at 13px; the selected chip inverts to text colour on the page colour.

### Source badges and priority tags

Outlined pills (11px, 1px border). Source badges show where a config value
comes from: muted by default, blue for dashboard, cyan for env. Priority tags
are 11px/700; high priority takes a blue border and accent text.

### Banners

A full-width notice with a 10px radius, 10px × 14px padding, a 1px tinted
border and a leading icon in the state text cut. Warning: orange at 10% fill
and 45% border. Info: blue at 10% fill and 40% border. Actions sit at the end
of the row; the text wraps under the icon on narrow screens.

### Navigation rail

Rail-text items with an icon, 8px × 12px, 9px radius, weight 550, with a white
6% hover wash. Icons sit in navy muted.

**Active:** white text, a cyan icon, a faint cyan → blue → purple wash inside,
and a 1px gradient border (cyan 70% to purple 50%). Below the nav a "Jump to…"
button opens the command palette and shows its ⌘K key. The footer holds the
health dot and version, the Gitea link, and the log-out button.

### Live Deck (signature)

The navy band at the top of the Overview, navy in both themes with a faint blue
radial glow in the top right. The deck head carries the 30px page title, a
health pill (a dot plus "Healthy"; orange tint and soft orange text when
stale), the last poll time, and the actions on the right (Board / List
segmented control, Poll now, Pause pickups). Pause and limit banners sit inside
it. Below, the vitals strip: five cells (Sessions, Held, Waiting, Spend 24h,
Spend 7d), each a 12px label, a 32px/800 tabular value and a 12px sub-line that
turns cyan when live and soft orange when in alarm. Inside the deck the theme
aliases are remapped to their navy-frame cuts, so every component placed on it
reads correctly.

### Pipeline board, lanes and cards (signature)

Four lanes on the deck: Up next, Working, In review, Blocked. A lane is a 12px
panel with a 3% white wash and a navy hairline. Its header (13px/700 title,
icon, count chip) is tinted per the Committed Lanes rule; the count chip is
800-weight tabular. Lanes cap at eight cards with a "more" link, and an empty
lane shows a single muted line. When pickups are paused, the Up next lane
desaturates and shows the orange hatch ribbon.

A **board card** is Navy 2 with a 16% white border and the board-card shadow:
a top line with the repo (muted) and the mono issue number, an optional
priority or PR tag, a two-line 650-weight title, and a meta line with the
branch (mono 11px), PR numbers and the last update. Blocked cards take an
orange border. A **live** card swaps its border for the animated conic
gradient, carries the flowing 3px strip along its foot and the cyan glow, and
adds a status line: a cyan dot, the phase and the elapsed time.

**Done / Dropped stamp.** When work leaves the board, its card dims to 25% and
a stamp covers it: "Done" (check icon) on #2B721C at 94% with a green inset
line, or "Dropped" on Navy 2 with a navy line. The card then leaves.

### Project card

The Projects page grid: a surface card (14px radius, 18px × 20px, ambient
shadow) with an 18px/800 name (owner in muted 500), a "now" line naming the
live or held issue with its state pill, a four-up stat list (12px label over
an 18px/750 value), the outcome bar, and a visible summary line in the 12px
muted foot. A live project takes the animated gradient border; one that needs
a human takes an orange border.

**Outcome bar.** A 6px full-radius track on surface 2 split into segments with
2px gaps: green for success, orange for error and timeout, purple for
rate-limited and aborted, and the live gradient for a run still going.

### Activity timeline

A list of events, each a 26px rounded (8px) icon tile in the event's tone,
then the text (650 for the actor, mono for the phase, an orange mono line for
an error), a meta value (cost or model) and a muted time. Tones: cyan live,
green ok, orange bad, purple wait. On the Activity page the list sits in a
card, grouped by day under sticky 13px muted day heads. A work item's run steps
use the same tones as nodes on a 2px vertical line.

### Command palette (⌘K)

A native `<dialog>`, 640px wide at most, 16px radius, the float shadow, over a
navy 55% backdrop with a 2px blur. A 16px search field sits over grouped
results (11px/700 muted group heads). Rows are 9px-radius with an icon, a
truncated label and a muted hint. The selected row takes the live gradient as
its border with a faint gradient wash over an opaque surface fill, and its
icon turns accent. A footer lists the keys.

### Icon set

Authored in `web/js/icons.js`: 24 × 24 line icons drawn with one 1.5px stroke,
round caps and joins, in `currentColor`, so they take their text's colour.
Rendered inline as SVG, 16px by default. No icon fonts, no glyph icons.

### Tables

Full width with collapsed borders and 8px × 10px cells over hairline rows, and
a faint surface-2 row hover. Headers use the 12px/600 muted label. Cells don't
wrap by default; `.wrap` cells break anywhere (18ch minimum). Error detail rows
are orange monospace.

### Config field row

A key (monospace, 600) with help text beside its control. A changed field adds
a blue "•" after the key. Unsaved changes bring up the sticky save bar: a
surface panel with a blue border, the float shadow, and the actions on the
right.

### Charts

Inline SVG daily bars in solid Dispatch Blue, turning cyan on hover, with muted
11px axes and dashed hairline grid lines. Horizontal cost bars are 8px
full-radius tracks on surface 2 with a solid Dispatch Blue fill.

### Log panel (signature)

A terminal set into the page: navy in both themes, 14px radius, monospace
12px, with timestamp, level and message columns (90px / 56px / 1fr). Levels:
cyan for info, orange for warn and error, muted slate for debug. Rows get a
faint white wash on hover.

### Dialog and toast

The dialog is a native `<dialog>` on the surface, at most 420px wide, over a
navy 60% backdrop. The toast is navy with white text, a green check icon and a
navy-line border, fixed bottom-right with the float shadow, and turns the
darker orange (#B8330F) for failures.

### Landing page

Navy in both themes, with a radial blue glow (18%) behind a 300px stacked
logo. A single translucent token field sits beside a primary button. Footer
links use rail text and turn white on hover.

## Motion

Motion reports state: a card changing lane, a number moving, a poll finishing.
There is one signature moment, the board card glide; everything else is short.

- **Board glide:** when the board changes, every card moves to its new place
  as a View Transition, 460ms on `cubic-bezier(0.22, 1.2, 0.36, 1)` (a slight
  overshoot). Without View Transitions, cards FLIP with the same timing. The
  card's old and new images cross-fade in 180ms, clipped to the card.
- **Card enter and exit:** a new card scales up from 0.92 and fades in over
  240ms; a removed card scales to 0.9 and fades out over 200ms.
- **Done stamp:** the stamp lands in 320ms (from 1.12 scale) and the card
  leaves the board 1.8s later.
- **Page change:** the new page fades in over 180ms on top of the opaque old
  one, so unchanged areas never dip.
- **Numbers:** vitals and counts tween to their new value over 600ms with an
  ease-out-expo curve, starting from wherever they are.
- **Poll sweep:** a 2px live-gradient line draws across the deck's foot and
  retracts over 900ms when a poll lands.
- **Ambient live loops:** the conic border turns every 3.2s and the foot strip
  flows every 1.8s, both linear.
- **Everything else:** 120–250ms on `cubic-bezier(0.16, 1, 0.3, 1)`: hovers
  150ms, palette open 160ms, toast 200ms; chart bars grow in 420ms and cost
  fills widen in 520ms on first draw.

**The Queue, Don't Interrupt Rule.** Transitions queue behind one still in
flight instead of cutting it off, and each one reads the latest state when it
runs.

**The Stable DOM Rule.** An element whose content has not changed is never
re-inserted, so ambient loops never restart on a refresh.

**Reduced motion:** with `prefers-reduced-motion`, everything snaps: no View
Transitions, no tweens, no sweep, 1ms transitions. A live card keeps its
gradient border as a still gradient, so live work stays visible.

## Do's and Don'ts

### Do:

- **Do** take colour from the brand tokens (`var(--id-*)`) through the theme
  aliases (`--bg`, `--surface`, `--accent`, `--ok`, `--warn`) so both themes
  follow automatically.
- **Do** keep the rail, the Overview deck, the log panel and the landing page
  navy in both themes.
- **Do** put new components on the deck through its remapped aliases
  (`--text`, `--muted`, `--*-text` become the `--navy-*` cuts) rather than
  hard-coding navy colours.
- **Do** put state on a pill or a dot using the four state hues, at 14–16%
  tint behind the state colour as text.
- **Do** tint lane headers and count chips in their state hue, and keep Up
  next neutral.
- **Do** set config keys, branches, issue numbers, logs and code in the mono
  stack.
- **Do** give every interactive element the 2px `--focus` outline.
- **Do** colour text through the `*-text` aliases (`--accent-text`,
  `--ok-text`, `--warn-text`, `--info-text`, `--review-text`), never the raw
  brand hue.
- **Do** run DOM changes that move cards through `withTransition`, and give
  every motion a reduced-motion end state.
- **Do** check every new screen at the 1180px and 820px breakpoints and on a
  phone.

### Don't:

- **Don't** load fonts, icon fonts or anything else from a CDN; the CSP
  allows only this origin. Self-host under `assets/brand/fonts/` instead.
- **Don't** use the live gradient on anything that is not running now:
  historical charts, meters, buttons, backgrounds, headings or text.
- **Don't** add a new hue for a new state. Map it onto cyan, purple, green or
  orange.
- **Don't** use orange for emphasis or decoration.
- **Don't** lift elements on hover or add shadow heights beyond resting and
  floating.
- **Don't** add a second long motion beside the board glide, or let a
  transition interrupt one in flight.
- **Don't** re-render unchanged DOM; it restarts the ambient loops.
- **Don't** hand-edit the generated files under `assets/brand/` (everything
  outside `src/` and `fonts/`). Rebuild with `assets/brand/build.py`.
