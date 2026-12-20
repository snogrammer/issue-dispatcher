// The activity timeline: runs starting and finishing, issues released.

import { h } from "./dom.js";
import { icon } from "./icons.js";
import { workLink } from "./api.js";
import { clock, dayLabel, shortAgo, usd, when } from "./format.js";

function describe(e, hideRepo) {
  const issue = hideRepo
    ? workLink(e.repo, e.issue)
    : [h("span", { class: "ev-repo" }, e.repo), " ", workLink(e.repo, e.issue)];
  switch (e.kind) {
    case "run.started":
      return {
        tone: "live",
        glyph: "play",
        text: [
          h("strong", {}, "Started "),
          h("span", { class: "ev-phase" }, e.phase),
          " on ",
          issue,
        ],
        meta: e.model ?? null,
      };
    case "run.finished": {
      const ok = e.exit === "success";
      const tone = ok ? "ok" : e.exit === "rate_limited" || e.exit === "aborted" ? "wait" : "bad";
      const verb =
        {
          success: "Finished",
          error: "Failed",
          timeout: "Timed out",
          rate_limited: "Rate limited",
          aborted: "Aborted",
        }[e.exit] ?? "Ended";
      return {
        tone,
        glyph: ok ? "check" : tone === "wait" ? "clock" : "alert",
        text: [
          h("strong", {}, `${verb} `),
          h("span", { class: "ev-phase" }, e.phase),
          " on ",
          issue,
        ],
        meta: e.costUsd === null ? null : usd(e.costUsd),
        error: ok ? null : e.error,
      };
    }
    case "work.done":
      return { tone: "ok", glyph: "check", text: [h("strong", {}, "Done "), issue], meta: null };
    case "work.abandoned":
      return {
        tone: "muted",
        glyph: "stop",
        text: [h("strong", {}, "Dropped "), issue],
        meta: null,
      };
    default:
      return { tone: "muted", glyph: "dot", text: [e.kind, " ", issue], meta: null };
  }
}

export function eventRow(e, { relative = false, hideRepo = false } = {}) {
  const d = describe(e, hideRepo);
  return h(
    "li",
    { class: `ev tone-${d.tone}` },
    h("span", { class: "ev-icon" }, icon(d.glyph, { size: 14 })),
    h(
      "div",
      { class: "ev-body" },
      h("div", { class: "ev-text" }, d.text),
      d.error ? h("div", { class: "ev-error", title: d.error }, d.error) : null,
    ),
    d.meta ? h("span", { class: "ev-meta" }, d.meta) : null,
    h(
      "time",
      { class: "ev-time", dateTime: e.at, title: when(e.at) },
      relative ? shortAgo(e.at) : clock(e.at),
    ),
  );
}

/** Events grouped under day headings; appendable for "Load older". */
export function timeline(
  events,
  into = h("div", { class: "timeline" }),
  { hideRepo = false } = {},
) {
  for (const e of events) {
    const label = dayLabel(e.at);
    let group = into.lastElementChild;
    if (!group || group.dataset.day !== label) {
      group = h(
        "section",
        { class: "day", dataset: { day: label } },
        h("h3", { class: "day-head" }, label),
        h("ol", { class: "events" }),
      );
      into.append(group);
    }
    group.querySelector(".events").append(eventRow(e, { hideRepo }));
  }
  return into;
}
