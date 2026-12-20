---
version: 1
slug: "web-index-html"
primary_target: "web/index.html"
related_targets: []
---

# Surface brief: dashboard (web/index.html)

Scope: the logged-in dashboard (Overview, Projects, Activity, Runs & costs, Config, Logs, work detail, ⌘K palette). Landing page out of scope.
Mode: Operate. Audience: the solo self-hosting operator, often on a phone, checking in between other work.
Job: see what's moving, stuck, next and what it costs; jump to a project or issue; leave.
Constraints: no build step, no CDN (Inter and JetBrains Mono self-hosted under /brand/fonts/), CSP style-src 'self' (CSSOM only), prefers-color-scheme themes, WCAG AA, reduced motion honoured.

## Direction contract

THESIS: The dashboard is a live dispatch floor, not a report. Work visibly flows Up next → Working → In review → merged. Refuses the category default of KPI tiles stacked over tables.

OWN-WORLD: A navy Live Deck tops Overview in both themes, continuing the navy rail into one L-shaped frame. Lanes commit a state hue to their header and count chip (neutral queue, cyan working, purple in-review, orange blocked). The cyan→blue→purple gradient means live: running-card current, bars, active nav, poll sweep, palette selection. 30px/800 titles, 32px tabular vitals, mono only for data.

STORY: Open, read the deck in one glance (sessions, held, waiting, spend, four lanes), click a card or a project, or press ⌘K to jump or act, then leave.

FIRST VIEWPORT: 1440 wide: 30px "Overview" with health pill and Poll / Pause actions right; pause banners above; full-width navy deck holding a one-line vitals strip then the four-lane board with running cards' animated current. Primary actions top right.

FORM: seed: none (pinned) — "Push the brand" (keep IssueDispatcher identity, make it much bolder) and "Live dispatch flow" (cards slide between lanes with View Transitions, running work carries a moving current, counts tick).

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
