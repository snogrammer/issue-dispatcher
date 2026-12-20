// Runs & costs: spend over time, by repo and by model, and the run history.

import { h, append } from "../dom.js";
import { api, fetchStatus, toast } from "../api.js";
import { dayChart, hbars } from "../charts.js";
import { compact, runCount, usd } from "../format.js";
import { card, empty, pageHead, RUN_HEADERS, runRows, segmented, stat } from "../ui.js";

const PHASES = ["implement", "fix-ci", "address-review", "rebase"];
const EXITS = ["success", "error", "timeout", "rate_limited", "aborted", "running"];

export async function runsPage({ query }) {
  const days = Number(query.get("days") ?? 30);
  const filters = Object.fromEntries(
    ["repo", "phase", "exit", "model"].map((k) => [k, query.get(k) ?? ""]),
  );
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== ""));
  qs.set("limit", "50");
  const [costs, page, status] = await Promise.all([
    api(`/api/costs?days=${days}`),
    api(`/api/runs?${qs}`),
    fetchStatus(),
  ]);

  const tbody = h("tbody", {}, runRows(page.runs));
  let next = page.next;
  const moreButton = h(
    "button",
    {
      type: "button",
      hidden: page.runs.length < 50,
      onclick: async () => {
        const params = new URLSearchParams(qs);
        params.set("before", String(next));
        moreButton.disabled = true;
        try {
          const older = await api(`/api/runs?${params}`);
          append(tbody, runRows(older.runs));
          next = older.next;
          if (older.runs.length < 50) moreButton.hidden = true;
        } catch (error) {
          toast(error.message, true);
        } finally {
          moreButton.disabled = false;
        }
      },
    },
    "Load more",
  );

  const hashWith = (key, value) => {
    const params = new URLSearchParams(location.hash.split("?")[1] ?? "");
    if (value) params.set(key, value);
    else params.delete(key);
    return `#/runs?${params}`;
  };
  const setFilter = (key, value) => (location.hash = hashWith(key, value));
  const select = (key, options, label) =>
    h(
      "select",
      { "aria-label": label, onchange: (e) => setFilter(key, e.target.value) },
      h("option", { value: "" }, `All ${label}`),
      options.map((o) => h("option", { value: o, selected: filters[key] === o }, o)),
    );
  const repos = [...new Set([...status.repos, ...costs.byRepo.map((r) => r.repo)])].sort();

  return {
    nodes: [
      pageHead("Runs & costs", {
        actions: [
          segmented(
            "Period",
            [7, 30, 90].map((d) => ({
              value: d,
              label: `${d}d`,
              href: hashWith("days", String(d)),
            })),
            days,
          ),
        ],
      }),
      h(
        "div",
        { class: "stats-row" },
        stat(`Spend, ${days}d`, usd(costs.total.costUsd), runCount(costs.total.runs)),
        stat("Per run", usd(costs.total.runs ? costs.total.costUsd / costs.total.runs : 0)),
        stat("Input tokens", compact(costs.total.inputTokens)),
        stat("Output tokens", compact(costs.total.outputTokens)),
      ),
      card("Daily spend", dayChart(costs.byDay, costs.since, costs.days)),
      h(
        "div",
        { class: "grid split" },
        card(
          "By project",
          hbars(
            costs.byRepo.map((r) => ({
              ...r,
              label: r.repo,
              labelEl: h("a", { href: `#/projects/${r.repo}` }, r.repo),
            })),
          ),
        ),
        card(
          "By model",
          hbars(costs.byModel.map((m) => ({ ...m, label: m.model ?? "CLI default" }))),
        ),
      ),
      card("Run history", [
        h(
          "div",
          { class: "filters" },
          select("repo", repos, "projects"),
          select("phase", PHASES, "phases"),
          select("exit", EXITS, "outcomes"),
          h("input", {
            type: "search",
            placeholder: "Model (exact)",
            value: filters.model,
            "aria-label": "Model",
            onchange: (e) => setFilter("model", e.target.value.trim()),
          }),
        ),
        page.runs.length
          ? h(
              "div",
              { class: "table-wrap" },
              h(
                "table",
                {},
                h(
                  "thead",
                  {},
                  h(
                    "tr",
                    {},
                    RUN_HEADERS.map((head) =>
                      h("th", { class: head.num ? "num" : "" }, head.label ?? head),
                    ),
                  ),
                ),
                tbody,
              ),
            )
          : empty("No runs match these filters."),
        h("div", { class: "row end" }, moreButton),
      ]),
    ],
  };
}
