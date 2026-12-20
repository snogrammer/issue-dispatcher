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

<!-- impeccable:design-map -->

Name: IssueDispatcher
Colors: primary: dispatch-blue #2678FF; secondary: signal-cyan #13BFE8; tertiary: branch-green #45A52F; neutral: navy #0B1726; primary: dispatch-blue-strong #1D63D6 (+30 more in the sidecar)
Fonts: Inter (page-title, vital-value, tile-value, card-title, section-title, body, meta, label, micro); JetBrains Mono (mono)
Type sizes: page-title 30px, vital-value 32px, tile-value 28px, card-title 18px, section-title 15px, body 14px, meta 13px, label 12px, micro 11px, mono 12px
Spacing: xs 8px, sm 12px, md 16px, lg 20px, card 18px 20px, view 28px 32px 56px, view-mobile 16px 16px 56px
Radius: control 8px, container 10px, lane 12px, card 14px, palette 16px, pill 999px
North Star: "The Control Room"
Rules:

- The Colour-Is-State Rule. A hue appears only to report a state: cyan for
- The Gradient Means Live Rule. The cyan → blue → purple gradient marks
- The Committed Lanes Rule. Each board lane commits to its state hue on the
- The Sparing Flare Rule. Orange means something needs a human.
- The Fill-Versus-Text Rule. Brand hues are fills, borders, bars and tints.
- The Two Heights Rule. There are only resting surfaces (cards, board cards)
- The Queue, Don't Interrupt Rule. Transitions queue behind one still in
- The Stable DOM Rule. An element whose content has not changed is never
  Elevation:
- Card ambient: --shadow-card
- Float: --shadow-float
- Board card: 0 2px 6px rgba(0, 0, 0, 0.22)
- Segment: 0 1px 2px rgba(11, 23, 38, 0.12)
- State ring: 0 0 0 3px
  Don't:
- Don't load fonts, icon fonts or anything else from a CDN; the CSP
- Don't use the live gradient on anything that is not running now:
- Don't add a new hue for a new state.
- Don't use orange for emphasis or decoration.
- Don't lift elements on hover or add shadow heights beyond resting and
- Don't add a second long motion beside the board glide, or let a
- Don't re-render unchanged DOM; it restarts the ambient loops.
- Don't hand-edit the generated files under `assets/brand/` (everything
  Do:
- Do take colour from the brand tokens (`var(--id-*)`) through the theme
- Do keep the rail, the Overview deck, the log panel and the landing page
- Do put new components on the deck through its remapped aliases
- (+7 more)
  Components (26): Buttons, Inputs and selects, Status pills, Banners, Navigation rail, Live Deck (signature), Project card, Activity timeline, Command palette (⌘K), Icon set, Tables, Config field row, Charts, Log panel (signature), Dialog and toast, Landing page, Primary Button, Default Button, Danger Button, Text Input, Status Pills, Segmented Control (+4 more in DESIGN.md)
  Map: assets/brand/fonts/
  Map: web/js/icons.js
  Map: assets/brand/
  Map: src/
  Map: assets/brand/build.py
  Full: .impeccable/design-full.md (read a section when you need its detail)
