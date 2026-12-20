// Activity: what the bot did, grouped by day, filterable by repo and kind.

import { h } from "../dom.js";
import { api, fetchStatus, toast } from "../api.js";
import { eventRow, timeline } from "../activity.js";
import { empty, pageHead, assignHint } from "../ui.js";

const KINDS = [
  { value: "", label: "Everything" },
  { value: "runs", label: "Runs" },
  { value: "failures", label: "Failures" },
  { value: "outcomes", label: "Done & dropped" },
];

const matchesKind = (kind) => (e) =>
  kind === "runs"
    ? e.kind.startsWith("run.")
    : kind === "failures"
      ? e.kind === "run.finished" && e.exit !== "success"
      : kind === "outcomes"
        ? e.kind.startsWith("work.")
        : true;

/** The last few events, for the overview. */
export function activityPeek(events) {
  if (events.length === 0) return empty("Nothing has happened yet.", assignHint());
  return h(
    "ol",
    { class: "events peek" },
    events.map((e) => eventRow(e, { relative: true })),
  );
}

export async function activityPage({ query }) {
  const repo = query.get("repo") ?? "";
  const kind = query.get("kind") ?? "";
  const PAGE = 100;
  const qs = new URLSearchParams({ limit: String(PAGE) });
  if (repo) qs.set("repo", repo);
  const [data, status] = await Promise.all([api(`/api/activity?${qs}`), fetchStatus()]);

  const keep = matchesKind(kind);
  const list = timeline(data.events.filter(keep));
  let next = data.next;
  const more = h(
    "button",
    {
      type: "button",
      hidden: data.events.length < PAGE,
      onclick: async () => {
        more.disabled = true;
        try {
          const params = new URLSearchParams(qs);
          params.set("before", next);
          const older = await api(`/api/activity?${params}`);
          timeline(older.events.filter(keep), list);
          next = older.next;
          more.hidden = older.events.length < PAGE;
        } catch (error) {
          toast(error.message, true);
        } finally {
          more.disabled = false;
        }
      },
    },
    "Load older",
  );

  const setFilter = (key, value) => {
    const params = new URLSearchParams(location.hash.split("?")[1] ?? "");
    if (value) params.set(key, value);
    else params.delete(key);
    location.hash = `#/activity?${params}`;
  };
  const repos = [...new Set(status.repos)].sort();

  const projectSelect = h(
    "select",
    { "aria-label": "Project", onchange: (e) => setFilter("repo", e.target.value) },
    h("option", { value: "" }, "All projects"),
    repos.map((r) => h("option", { value: r, selected: r === repo }, r)),
  );

  return {
    nodes: [
      pageHead("Activity", {
        sub: "Runs starting and finishing, and issues the bot finished or dropped. Newest first.",
      }),
      h(
        "div",
        { class: "filter-row" },
        h(
          "nav",
          { class: "chips", "aria-label": "Kind" },
          KINDS.map((k) =>
            h(
              "button",
              {
                type: "button",
                class: `chip${k.value === kind ? " on" : ""}`,
                "aria-pressed": String(k.value === kind),
                onclick: () => setFilter("kind", k.value),
              },
              k.label,
            ),
          ),
        ),
        projectSelect,
      ),
      list.childElementCount
        ? list
        : empty(
            kind ? "Nothing of that kind in the latest events." : "Nothing has happened yet.",
            kind ? null : assignHint(),
          ),
      h("div", { class: "row end" }, more),
    ],
  };
}
