// Work: the list view of held issues, and one issue's record and run timeline.

import { h } from "../dom.js";
import { icon } from "../icons.js";
import { api, fetchStatus, giteaIssueUrl, giteaLink, prLink, session, repoLink } from "../api.js";
import { ago, compact, runCount, runDuration, shortAgo, usd, when } from "../format.js";
import {
  assignHint,
  card,
  empty,
  pageHead,
  pill,
  segmented,
  table,
  WORK_HEADERS,
  workRows,
} from "../ui.js";

export async function workPage() {
  const status = await fetchStatus();
  return {
    nodes: [
      pageHead("Work", {
        actions: [
          segmented(
            "View",
            [
              { value: "board", label: "Board", href: "#/", icon: "board" },
              { value: "list", label: "List", href: "#/work", icon: "list" },
            ],
            "list",
          ),
        ],
        sub: `Issues assigned to ${session?.botUsername ?? "the bot"} that it's holding, then what's waiting.`,
      }),
      card(
        "Held",
        table(
          WORK_HEADERS,
          workRows(status.work),
          empty("No issues held right now.", assignHint()),
        ),
      ),
      card(
        `Up next (${status.queue.waiting})`,
        table(
          ["Ticket", "Title", "Priority"],
          status.queue.items.map((item) =>
            h(
              "tr",
              {},
              h(
                "td",
                {},
                h("span", { class: "muted" }, `${item.repo} `),
                item.pullRequest
                  ? prLink(item.repo, item.number)
                  : h(
                      "a",
                      {
                        href: giteaIssueUrl(item.repo, item.number),
                        target: "_blank",
                        rel: "noreferrer",
                      },
                      `#${item.number}`,
                    ),
              ),
              h("td", { class: "wrap" }, item.title),
              h(
                "td",
                {},
                item.priority === "normal"
                  ? h("span", { class: "muted" }, "normal")
                  : h("span", { class: `prio ${item.priority}` }, item.priority),
              ),
            ),
          ),
          empty("Nothing else is assigned to the bot."),
        ),
      ),
    ],
  };
}

function runStep(run) {
  const tone = !run.exit
    ? "live"
    : run.exit === "success"
      ? "ok"
      : run.exit === "rate_limited" || run.exit === "aborted"
        ? "wait"
        : "bad";
  return h(
    "li",
    { class: `step tone-${tone}` },
    h("span", { class: "step-node", "aria-hidden": "true" }),
    h(
      "div",
      { class: "step-body" },
      h(
        "div",
        { class: "step-head" },
        h("strong", {}, run.phase),
        run.exit ? pill(run.exit) : pill("running", "running live"),
        h("span", { class: "spacer" }),
        h("span", { class: "step-cost" }, usd(run.costUsd)),
      ),
      h(
        "div",
        { class: "step-meta" },
        h(
          "span",
          { title: when(run.startedAt) },
          icon("clock", { size: 12 }),
          `${ago(run.startedAt)}, took ${runDuration(run)}`,
        ),
        h("span", {}, run.model ?? "default model", run.effort ? ` · ${run.effort}` : ""),
        run.inputTokens !== undefined && run.inputTokens !== null
          ? h("span", {}, `${compact(run.inputTokens)} in / ${compact(run.outputTokens)} out`)
          : null,
        h("span", { class: "mono muted" }, `run ${run.id}`),
      ),
      run.error ? h("pre", { class: "step-error" }, run.error) : null,
    ),
  );
}

export async function workDetailPage({ parts }) {
  const repo = `${parts[1]}/${parts[2]}`;
  const issue = parts[3];
  const data = await api(`/api/work/${repo}/${issue}`);
  const status = await fetchStatus().catch(() => null);
  const work = data.work;
  const title =
    status?.work.find((w) => w.repo === repo && String(w.issue) === issue)?.title ?? null;
  const total = data.runs.reduce((sum, run) => sum + (run.costUsd ?? 0), 0);
  const facts = work
    ? [
        ["State", pill(work.state)],
        ["Branch", h("span", { class: "mono" }, work.branch ?? "—")],
        [
          "Pull requests",
          work.prStack.length
            ? work.prStack.map((pr, i) => [
                i ? h("span", { class: "muted" }, " → ") : "",
                prLink(repo, pr),
              ])
            : "—",
        ],
        ["Fix rounds", String(work.fixAttempts)],
        ["Head", h("span", { class: "mono" }, work.lastSha ? work.lastSha.slice(0, 10) : "—")],
        ["Session", h("span", { class: "mono" }, work.sessionId ?? "—")],
        ["Started", when(work.createdAt)],
        ["Updated", `${shortAgo(work.updatedAt)} ago`],
      ]
    : [["State", h("span", { class: "muted" }, "No longer held. Its run history is below.")]];
  return {
    nodes: [
      pageHead(title ?? `${repo} #${issue}`, {
        back: { href: "#/", label: "Overview" },
        extra: [giteaLink(giteaIssueUrl(repo, issue), "Open the issue in Gitea")],
        sub: [repoLink(repo), ` #${issue} · ${runCount(data.runs.length)} · ${usd(total)}`],
      }),
      h(
        "div",
        { class: "grid detail" },
        card(
          "Record",
          h(
            "dl",
            { class: "facts" },
            facts.map(([label, value]) => h("div", {}, h("dt", {}, label), h("dd", {}, value))),
          ),
        ),
        card(
          "Runs",
          data.runs.length
            ? h("ol", { class: "steps" }, data.runs.map(runStep))
            : empty("No runs recorded."),
        ),
      ),
    ],
  };
}
