// Overview: the navy Live Deck (title, vitals, the pipeline board), then what
// happened recently and the projects at a glance.

import { h, fill, fillFrom } from "../dom.js";
import { icon } from "../icons.js";
import { ACTIONS, api, fetchStatus } from "../api.js";
import { activityPeek } from "./activity.js";
import { projectRows } from "./projects.js";
import { createBoard } from "../board.js";
import { duration, runCount, shortAgo, usd } from "../format.js";
import { replay, tween } from "../motion.js";
import { card, moreLink, pauseBanners, segmented, skeleton } from "../ui.js";
import { renderHealth } from "../shell.js";

function vital(label, cls = "") {
  const value = h("span", { class: "vital-value" }, "—");
  const sub = h("span", { class: "vital-sub" });
  const el = h(
    "div",
    { class: `vital ${cls}`.trim() },
    h("span", { class: "vital-label" }, label),
    value,
    sub,
  );
  return { el, value, sub };
}

export async function overviewPage() {
  const [status, activity, projects] = await Promise.all([
    fetchStatus(),
    api("/api/activity?limit=8").catch(() => ({ events: [] })),
    api("/api/projects?days=7").catch(() => ({ repos: [] })),
  ]);

  const board = createBoard();
  const vitals = {
    sessions: vital("Sessions"),
    held: vital("Held"),
    waiting: vital("Waiting"),
    day: vital("Spend 24h", "money"),
    week: vital("Spend 7d", "money"),
    alerts: vital("Alerts 7d"),
  };
  const healthPill = h("span", { class: "deck-health" });
  const lastPoll = h("span", { class: "deck-poll" });
  const pauseButton = h("button", { type: "button" });
  const banners = h("div", { class: "banners" });
  const sweep = h("div", { class: "sweep", "aria-hidden": "true" });
  const deck = h(
    "section",
    { class: "deck", "aria-label": "Live pipeline" },
    h(
      "header",
      { class: "deck-head" },
      h("h1", {}, "Overview"),
      healthPill,
      lastPoll,
      h("span", { class: "spacer" }),
      segmented(
        "View",
        [
          { value: "board", label: "Board", href: "#/", icon: "board" },
          { value: "list", label: "List", href: "#/work", icon: "list" },
        ],
        "board",
      ),
      h(
        "button",
        {
          type: "button",
          class: "on-navy",
          onclick: ACTIONS.pollNow,
        },
        icon("refresh"),
        "Poll now",
      ),
      pauseButton,
    ),
    banners,
    h(
      "div",
      { class: "vitals" },
      Object.values(vitals).map((v) => v.el),
    ),
    board.el,
    sweep,
  );

  const recent = h("div", { class: "recent" });
  const projectList = h("div", { class: "project-peek" });
  let lastTick = null;

  function paint(status, activity, projects) {
    renderHealth(status);
    const { sessions, costs, work, queue, pauses, health } = status;
    deck.classList.toggle("is-paused", Boolean(pauses.manual));
    deck.classList.toggle("is-stale", !health.ok);
    fill(
      healthPill,
      h("span", { class: `dot ${health.ok ? "ok" : "bad"}` }),
      health.ok ? "Healthy" : `Stale for ${duration(health.staleSeconds * 1000)}`,
    );
    lastPoll.textContent = health.lastTickAt
      ? `Polled ${shortAgo(health.lastTickAt)}${shortAgo(health.lastTickAt) === "now" ? "" : " ago"}`
      : "Waiting for the first poll";
    if (lastTick !== null && health.lastTickAt !== lastTick) replay(sweep, "run");
    lastTick = health.lastTickAt;

    fill(
      pauseButton,
      pauses.manual ? icon("play") : icon("pause"),
      pauses.manual ? "Resume pickups" : "Pause pickups",
    );
    pauseButton.className = pauses.manual ? "primary" : "on-navy danger";
    pauseButton.onclick = pauses.manual ? ACTIONS.resume : ACTIONS.pause;
    fill(banners, pauseBanners(pauses));

    const int = (v) => String(Math.round(v));
    tween(vitals.sessions.value, sessions.running, (v) => `${Math.round(v)}/${sessions.max}`);
    vitals.sessions.sub.textContent = sessions.running ? "Claude runs live" : "idle";
    vitals.sessions.el.classList.toggle("live", sessions.running > 0);
    tween(vitals.held.value, work.length, int);
    vitals.held.sub.textContent = work.length
      ? `${work.filter((w) => w.state === "blocked").length} blocked`
      : "none held";
    vitals.held.el.classList.toggle(
      "alarm",
      work.some((w) => w.state === "blocked"),
    );
    tween(vitals.waiting.value, queue.waiting, int);
    vitals.waiting.sub.textContent = `${queue.total} assigned`;
    tween(vitals.day.value, costs.last24h.costUsd, usd);
    vitals.day.sub.textContent = runCount(costs.last24h.runs);
    tween(vitals.week.value, costs.last7d.costUsd, usd);
    vitals.week.sub.textContent = runCount(costs.last7d.runs);

    // Bugsink triage: shown once intake has seen an alert.
    const triage = {
      filed: 0,
      config: 0,
      ignored: 0,
      burst: 0,
      stale: 0,
      ...status.bugsink?.last7d,
    };
    const alerts = triage.filed + triage.config + triage.ignored + triage.burst + triage.stale;
    vitals.alerts.el.hidden = alerts === 0;
    tween(vitals.alerts.value, alerts, int);
    vitals.alerts.sub.textContent = `${triage.filed} filed · ${triage.config} config · ${triage.burst} burst · ${triage.stale} stale · ${triage.ignored} ignored`;
    vitals.alerts.el.title =
      "Bugsink alerts in the last 7 days: filed for the bot, filed as configuration for a human, folded into an earlier issue's burst, closed as stale (its code is gone), or dropped by an ignore pattern.";

    board.update(status);

    fillFrom(recent, activity.events, activityPeek);
    fillFrom(
      projectList,
      [status.repos, status.work, status.queue.items, status.running, projects.repos],
      () => projectRows(status, projects.repos),
    );
  }

  paint(status, activity, projects);

  return {
    nodes: [
      deck,
      h(
        "div",
        { class: "grid split" },
        card("Recently", recent, { action: moreLink("#/activity", "All activity") }),
        card("Projects", projectList, { action: moreLink("#/projects", "All projects") }),
      ),
    ],
    refresh: async () => {
      const [s, a, p] = await Promise.all([
        fetchStatus(),
        api("/api/activity?limit=8").catch(() => activity),
        api("/api/projects?days=7").catch(() => projects),
      ]);
      paint(s, a, p);
    },
    teardown: board.teardown,
  };
}

export const overviewSkeleton = () => [
  h(
    "section",
    { class: "deck loading" },
    h("header", { class: "deck-head" }, h("h1", {}, "Overview")),
    skeleton(3),
  ),
];
