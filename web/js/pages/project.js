// One project: its own small pipeline deck, spend over time, models, recent
// activity and runs.

import { h } from "../dom.js";
import { api, fetchStatus, giteaLink, giteaRepoUrl } from "../api.js";
import { createBoard } from "../board.js";
import { dayChart, hbars, outcomeBar } from "../charts.js";
import { pct, runCount, successRate, usd } from "../format.js";
import { timeline } from "../activity.js";
import {
  card,
  empty,
  moreLink,
  pageHead,
  RUN_HEADERS_COMPACT,
  runRows,
  segmented,
  stat,
  table,
} from "../ui.js";

export const projectTabs = (repo, current) =>
  segmented(
    "Section",
    [
      { value: "overview", label: "Overview", href: `#/projects/${repo}` },
      { value: "settings", label: "Settings", href: `#/projects/${repo}/settings` },
    ],
    current,
  );

export async function projectPage({ parts, query }) {
  const repo = `${parts[1]}/${parts[2]}`;
  const days = Number(query.get("days") ?? 30);
  const enc = encodeURIComponent(repo);
  const [status, costs, projects, activity, runs] = await Promise.all([
    fetchStatus(),
    api(`/api/costs?days=${days}&repo=${enc}`),
    api(`/api/projects?days=${days}`),
    api(`/api/activity?repo=${enc}&limit=12`),
    api(`/api/runs?repo=${enc}&limit=15`),
  ]);
  const stats = projects.repos.find((r) => r.repo === repo) ?? null;
  const watched = status.repos.includes(repo);
  const board = createBoard({ repo, compact: true });
  board.update(status);

  return {
    nodes: [
      pageHead(repo, {
        back: { href: "#/projects", label: "Projects" },
        extra: [
          giteaLink(giteaRepoUrl(repo)),
          watched ? null : h("span", { class: "pill warn" }, "not watched"),
        ],
        actions: [
          projectTabs(repo, "overview"),
          segmented(
            "Period",
            [7, 30, 90].map((d) => ({
              value: d,
              label: `${d}d`,
              href: `#/projects/${repo}?days=${d}`,
            })),
            days,
          ),
        ],
      }),
      h("section", { class: "deck mini", "aria-label": `${repo} pipeline` }, board.el),
      h(
        "div",
        { class: "stats-row" },
        stat(`Spend, ${days}d`, usd(costs.total.costUsd), runCount(costs.total.runs)),
        stat("Per run", usd(costs.total.runs ? costs.total.costUsd / costs.total.runs : 0)),
        stat(
          "Success",
          pct(successRate(stats?.exits)),
          stats ? outcomeBar(stats.exits, stats.running) : null,
        ),
        stat(
          "Done",
          String(stats?.done ?? 0),
          stats?.abandoned ? `${stats.abandoned} dropped` : "issues finished",
        ),
      ),
      h(
        "div",
        { class: "grid split wide-left" },
        card(
          "Daily spend",
          dayChart(costs.byDay, costs.since, costs.days, { label: `${repo} daily cost` }),
        ),
        card(
          "By model",
          hbars(costs.byModel.map((m) => ({ ...m, label: m.model ?? "CLI default" }))),
        ),
      ),
      h(
        "div",
        { class: "grid split" },
        card(
          "Activity",
          activity.events.length
            ? timeline(activity.events)
            : empty("Nothing has happened here yet."),
          { action: moreLink(`#/activity?repo=${enc}`, "All activity") },
        ),
        card(
          "Recent runs",
          table(RUN_HEADERS_COMPACT, runRows(runs.runs, { compact: true }), empty("No runs yet.")),
          {
            action: moreLink(`#/runs?repo=${enc}`, "Run history"),
          },
        ),
      ),
    ],
    refresh: async () => board.update(await fetchStatus()),
    teardown: board.teardown,
  };
}
