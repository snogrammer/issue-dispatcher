// Projects: one card per watched repo with what it's holding, what's waiting,
// what it cost and how its runs went.

import { fillFrom, h, keyed } from "../dom.js";
import { icon } from "../icons.js";
import { api, fetchStatus, giteaLink, giteaRepoUrl, workLink } from "../api.js";
import { outcomeBar } from "../charts.js";
import { pct, plural, runCount, shortAgo, successRate, usd } from "../format.js";
import { empty, pageHead, pill, segmented } from "../ui.js";
import { projectSetup } from "./project-setup.js";

function byRepo(status, stats) {
  const map = new Map(stats.map((s) => [s.repo, s]));
  return status.repos.map((repo) => ({
    repo,
    held: status.work.find((w) => w.repo === repo) ?? null,
    waiting: status.queue.items.filter((q) => q.repo === repo).length,
    live: status.running.find((r) => r.repo === repo) ?? null,
    stats: map.get(repo) ?? null,
  }));
}

/** Compact rows for the overview. */
export function projectRows(status, stats) {
  const rows = byRepo(status, stats);
  if (rows.length === 0)
    return empty("No repos watched yet.", "Switch some on from the Projects page.");
  return h(
    "ul",
    { class: "proj-rows" },
    rows.map((p) =>
      h(
        "li",
        { class: p.live ? "live" : "" },
        h("span", { class: `dot ${p.live ? "live" : p.held ? p.held.state : "idle"}` }),
        h("a", { class: "proj-name", href: `#/projects/${p.repo}` }, p.repo),
        h(
          "span",
          { class: "proj-state" },
          p.held
            ? [workLink(p.repo, p.held.issue), " ", pill(p.held.state)]
            : h("span", { class: "muted" }, "idle"),
        ),
        h("span", { class: "proj-num" }, p.waiting ? `${p.waiting} waiting` : ""),
        h("span", { class: "proj-num money" }, usd(p.stats?.costUsd ?? 0)),
      ),
    ),
  );
}

/** "15 runs · 2 failed · 1 running": what the outcome bar shows, in words. */
function outcomeSummary(s) {
  const failed = (s.exits.error ?? 0) + (s.exits.timeout ?? 0);
  const waited = (s.exits.rate_limited ?? 0) + (s.exits.aborted ?? 0);
  return [
    runCount(s.runs),
    failed ? `${failed} failed` : null,
    waited ? `${waited} interrupted` : null,
    s.running ? `${s.running} running` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function projectCard(p) {
  const s = p.stats;
  const rate = successRate(s?.exits);
  return h(
    "article",
    { class: `proj-card${p.live ? " live" : ""}${p.held?.state === "blocked" ? " alarm" : ""}` },
    h(
      "header",
      { class: "proj-head" },
      h(
        "a",
        { class: "proj-title", href: `#/projects/${p.repo}` },
        h("span", { class: "owner" }, `${p.repo.split("/")[0]}/`),
        p.repo.split("/")[1],
      ),
      giteaLink(giteaRepoUrl(p.repo)),
    ),
    h(
      "div",
      { class: "proj-now" },
      p.held
        ? [
            p.live ? h("span", { class: "pulse", "aria-hidden": "true" }) : null,
            workLink(
              p.repo,
              p.held.issue,
              p.held.title ? `#${p.held.issue} ${p.held.title}` : `#${p.held.issue}`,
            ),
            pill(p.live ? p.live.phase : p.held.state, p.live ? "running" : p.held.state),
          ]
        : h("span", { class: "muted" }, "Idle"),
    ),
    h(
      "dl",
      { class: "proj-stats" },
      h("div", {}, h("dt", {}, "Waiting"), h("dd", {}, String(p.waiting))),
      h("div", {}, h("dt", {}, "Spend"), h("dd", {}, usd(s?.costUsd ?? 0))),
      h("div", {}, h("dt", {}, "Success"), h("dd", {}, pct(rate))),
      h("div", {}, h("dt", {}, "Done"), h("dd", {}, String(s?.done ?? 0))),
    ),
    outcomeBar(s?.exits, s?.running ?? 0),
    h(
      "footer",
      { class: "proj-foot" },
      h("span", {}, s ? outcomeSummary(s) : "No runs yet"),
      s?.lastRunAt
        ? h(
            "span",
            {},
            icon("clock", { size: 12 }),
            shortAgo(s.lastRunAt) === "now"
              ? "last run just now"
              : `last run ${shortAgo(s.lastRunAt)} ago`,
          )
        : null,
    ),
  );
}

/** Repos selected for watching that can't be, and why. */
const skippedList = (list) => [
  h("h2", {}, "Not watching"),
  h(
    "ul",
    {},
    list.map((skip) =>
      h(
        "li",
        {},
        h("span", { class: "mono" }, skip.name),
        h("span", { class: "muted" }, skip.reason),
      ),
    ),
  ),
];

export async function projectsPage({ query }) {
  const days = Number(query.get("days") ?? 7);
  const [status, data] = await Promise.all([fetchStatus(), api(`/api/projects?days=${days}`)]);
  const grid = h("div", { class: "proj-grid" });
  const none = empty("No repos watched yet.", "Switch on Watch for a repo below.");
  const count = h("span", { class: "count-badge" });
  const skipped = h("section", { class: "skipped" });
  // Patch cards in place, so a live card's current keeps flowing.
  const update = (s, d) => {
    const rows = byRepo(s, d.repos);
    keyed(grid, rows, (r) => r.repo, projectCard);
    none.hidden = rows.length > 0;
    count.textContent = plural(rows.length, "repo");
    const list = s.skippedRepos ?? [];
    skipped.hidden = list.length === 0;
    fillFrom(skipped, list, skippedList);
  };
  update(status, data);
  return {
    nodes: [
      pageHead("Projects", {
        extra: [count],
        actions: [
          segmented(
            "Period",
            [7, 30, 90].map((d) => ({ value: d, label: `${d}d`, href: `#/projects?days=${d}` })),
            days,
          ),
        ],
        sub: `What each watched repo is holding now, and its runs over the last ${days} days.`,
      }),
      grid,
      none,
      skipped,
      projectSetup(),
    ],
    refresh: async () => {
      const [s, d] = await Promise.all([
        fetchStatus(),
        api(`/api/projects?days=${days}`).catch(() => data),
      ]);
      update(s, d);
    },
  };
}
