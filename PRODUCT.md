# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: the solo self-hosting operator.** One person runs IssueDispatcher
against their own Gitea repos and opens the dashboard between other work,
often from a phone, to check that the bot is healthy, not stuck, and not
burning money. Then they leave.

**Secondary: open-source adopters.** Engineers who find the project, self-host
it on their own Gitea, and need to understand and trust the bot quickly. They
meet the README, the brand, and the logged-out landing page first.

## Product Purpose

IssueDispatcher dispatches Gitea issues assigned to a bot user to headless
Claude Code. It follows the resulting pull requests through CI to merge, feeds
CI failures and review feedback back to Claude, and collects open questions in
one issue per ticket for a human. Success means a backlog moves forward without
babysitting, and the operator trusts what the bot did while they were away.

## Positioning

- Gitea-native and self-hosted. Gitea is the interface: humans steer by
  assigning and unassigning, labels, review comments, `/merge`, and ticking
  questions issues.
- Labels are the state (`claude:working`, `claude:in-review`, `claude:blocked`).
  A restart or a lost database loses nothing, because in-flight work resumes
  from what Gitea says.
- Claude only commits. The dispatcher pushes and talks to Gitea, so the Gitea
  token never enters Claude's environment.
- PRs merge on green CI without human review, which is stated plainly rather
  than hidden.
- One slot per repo, with governors for Claude usage limits, the CI runner
  queue, and the session cap.

## Operating Context

- Gitea issues, PRs, labels and Actions (or any CI that posts commit statuses).
- Deployed as a Docker image on Coolify or Portainer. The dashboard runs on
  `STATUS_PORT` behind an HTTPS reverse proxy, and `/status` gives the same
  overview as JSON.
- Optional Bugsink intake: production errors become Gitea issues that the bot
  fixes, and they are resolved after the fix merges.
- Gitea stays the place to steer. The dashboard is for watching, plus a kill
  switch and runtime tuning.

## Capabilities and Constraints

- Dashboard pages: Overview (health, pauses, runs in progress, held work, the
  queue, cost tiles, recent runs, repos), Work (each issue held, with a
  per-issue run timeline), Runs & costs, Config (live-editable runtime
  overrides), and Logs (live tail). Overview and Work refresh every 5 seconds.
- Actions: pause and resume pickups, poll now, clear a usage-limit or auth
  pause.
- Auth: token login with an HttpOnly cookie. Logged-out visitors see only a
  landing page with the logo, a token field and an optional home link. The
  dashboard is locked when `DASHBOARD_TOKEN` is unset.
- Strict CSP: no inline script and no external assets. The only allowed
  external origin is an optional Plausible analytics script.
- Terminology: **IssueDispatcher** is the product name in anything a person
  reads. `claude-dispatcher` is the repo, package, image and compose service
  name, and appears in issue markers (`<!-- claude-dispatcher:… -->`) that state
  recovery parses, so those must never change. Other terms: run, phase, fix
  round, PR stack, questions issue, usage-limit pause, pickups.

## Brand Commitments

- Name: IssueDispatcher. Tagline: "Turn Gitea issues into autonomous Claude
  Code work."
- The mark is a hex badge with a terminal prompt, motion lines and a Git branch
  badge, built from `assets/brand/src/mark.svg.part` by
  `assets/brand/build.py`. Outputs are never edited by hand.
- The existing brand tokens (`assets/brand/web/brand-variables.css`) and type
  (Inter, JetBrains Mono) are documented in `docs/brand.md`. They are recorded
  here as commitments, not expanded.
- Voice: plain, direct and technical, like the README and docs. Risks are
  stated outright.

## Evidence on Hand

- README.md, `docs/` (workflow, config, labels, deploy, operations, dashboard,
  Bugsink, plugins, brand), the brand kit under `assets/brand/`, and the OG
  image `assets/brand/social/og-image.png`.
- Real production experience from the Bugsink rollout (written up as a draft
  post on snogrammer.com).
- None of these exist: testimonials, user or install counts, benchmarks. Do
  not fabricate any of them.

## Product Principles

1. **Answer "is it OK?" at a glance.** Health, pauses, stuck work and spend come
   before detail.
2. **Gitea steers and the dashboard watches.** The dashboard is the gauge
   cluster and kill switch, not a second place to manage issues.
3. **Be honest about risk.** Auto-merge without review and untrusted input are
   stated plainly, never softened.
4. **Nothing instance-specific.** It must stay open-sourceable, so URLs, names
   and repos come from config.
5. **State survives restarts.** The UI reflects what is read back from Gitea
   and SQLite, never only in-memory assumptions.

## Accessibility & Inclusion

- WCAG 2.2 AA: contrast, full keyboard access, visible focus.
- Light and dark themes are both required.
- Usable on a phone for quick status checks.
- Self-contained assets under the strict CSP (no CDNs or external fonts).
