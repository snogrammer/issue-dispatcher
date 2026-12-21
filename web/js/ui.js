// Shared building blocks: page heads, cards, pills, tables, stats, empty
// states, skeletons and the pause banners.

import { h } from "./dom.js";
import { icon } from "./icons.js";
import { ACTIONS, prLink, session, workLink, repoLink } from "./api.js";
import { ago, num, runDuration, shortAgo, until, usd, when } from "./format.js";

export const pill = (text, kind = text) =>
  h(
    "span",
    { class: `pill ${kind ?? ""}` },
    text === "rate_limited" ? "rate limited" : (text ?? "—"),
  );

/** Page title row: title, optional extras, actions pushed right. */
export function pageHead(title, { back, extra = [], actions = [], sub } = {}) {
  return h(
    "header",
    { class: "page-head" },
    back ? h("a", { class: "back", href: back.href }, icon("back"), back.label) : null,
    h(
      "div",
      { class: "title-row" },
      h("h1", {}, title),
      extra,
      h("span", { class: "spacer" }),
      actions,
    ),
    sub ? h("p", { class: "lede" }, sub) : null,
  );
}

export function card(title, body, { action, cls = "" } = {}) {
  return h(
    "section",
    { class: `card ${cls}`.trim() },
    title
      ? h("div", { class: "card-head" }, h("h2", {}, title), h("span", { class: "spacer" }), action)
      : null,
    body,
  );
}

/** Where a config value comes from: default, file, env or dashboard. */
export function sourceBadge(source) {
  const labels = { dashboard: "dashboard", env: "env", file: "file", default: "default" };
  return h(
    "span",
    { class: `source ${source}`, title: `Value comes from: ${source}` },
    labels[source] ?? source,
  );
}

/** "See all →" style link for a card head. */
export const moreLink = (href, text) =>
  h("a", { class: "more", href }, text, icon("arrow", { size: 14 }));

export function stat(label, value, sub, { cls = "" } = {}) {
  return h(
    "div",
    { class: `stat ${cls}`.trim() },
    h("div", { class: "stat-label" }, label),
    h("div", { class: "stat-value" }, value),
    sub ? h("div", { class: "stat-sub" }, sub) : null,
  );
}

/** An empty state that says how to get something here. */
export function empty(message, hint) {
  return h(
    "div",
    { class: "empty" },
    h("p", {}, message),
    hint ? h("p", { class: "hint" }, hint) : null,
  );
}

/** "Assign an issue to @bot in Gitea", with a button that copies the bot's name. */
export function assignHint() {
  const bot = session?.botUsername ?? "the bot";
  return [
    "Assign an issue to ",
    h(
      "button",
      {
        type: "button",
        class: "chip-button",
        title: "Copy the bot's username",
        onclick: async (e) => {
          const button = e.currentTarget;
          try {
            await navigator.clipboard.writeText(bot);
            button.classList.add("copied");
            setTimeout(() => button.classList.remove("copied"), 1400);
          } catch {
            /* Clipboard blocked: the name is on screen anyway. */
          }
        },
      },
      `@${bot}`,
      icon("copy", { size: 13 }),
    ),
    " in Gitea and it shows up here on the next poll.",
  ];
}

export function skeleton(lines = 4) {
  return h(
    "div",
    { class: "skeleton", "aria-busy": "true", "aria-label": "Loading" },
    Array.from({ length: lines }, (_, i) => h("div", { class: `sk-line w${(i % 3) + 1}` })),
  );
}

export function table(headers, rows, emptyEl = empty("Nothing here yet.")) {
  if (rows.length === 0) return emptyEl;
  return h(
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
          headers.map((head) => h("th", { class: head.num ? "num" : "" }, head.label ?? head)),
        ),
      ),
      h("tbody", {}, rows),
    ),
  );
}

export const RUN_HEADERS = [
  "Run",
  "Issue",
  "Phase",
  "Model",
  "Started",
  "Took",
  "Outcome",
  { label: "Cost", num: true },
  { label: "Tokens in / out", num: true },
];

/** Headers for runRows(runs, { compact: true }): no run id, issue without its repo. */
export const RUN_HEADERS_COMPACT = RUN_HEADERS.filter((head) => head !== "Run");

export function runRows(runs, { showIssue = true, compact = false } = {}) {
  const columns = compact ? RUN_HEADERS_COMPACT.length : RUN_HEADERS.length;
  return runs.flatMap((run) => {
    const row = h(
      "tr",
      {},
      compact ? null : h("td", { class: "mono muted" }, run.id),
      h(
        "td",
        {},
        showIssue && !compact
          ? [h("span", { class: "muted" }, `${run.repo} `), workLink(run.repo, run.issue)]
          : workLink(run.repo, run.issue),
      ),
      h("td", {}, run.phase),
      h(
        "td",
        {},
        run.model ?? h("span", { class: "muted" }, "default"),
        run.effort ? h("span", { class: "muted" }, ` · ${run.effort}`) : null,
      ),
      h("td", { title: when(run.startedAt) }, ago(run.startedAt)),
      h("td", { class: "num-plain" }, runDuration(run)),
      h("td", {}, run.exit ? pill(run.exit) : pill("running", "running live")),
      h("td", { class: "num" }, usd(run.costUsd)),
      h(
        "td",
        { class: "num muted" },
        run.inputTokens === undefined && run.outputTokens === undefined
          ? "—"
          : `${num(run.inputTokens)} / ${num(run.outputTokens)}`,
      ),
    );
    return run.error
      ? [row, h("tr", { class: "detail" }, h("td", { colSpan: columns }, run.error))]
      : [row];
  });
}

export const WORK_HEADERS = [
  "Issue",
  "State",
  "Branch",
  "PRs",
  { label: "Fix rounds", num: true },
  "Updated",
];

export function workRows(work) {
  return work.map((item) =>
    h(
      "tr",
      {},
      h(
        "td",
        { class: "wrap" },
        h("span", { class: "muted" }, `${item.repo} `),
        workLink(item.repo, item.issue),
        item.title ? h("div", { class: "row-title" }, item.title) : null,
      ),
      h("td", {}, pill(item.state)),
      h("td", { class: "mono" }, item.branch ?? "—"),
      h(
        "td",
        {},
        item.pullRequests.length
          ? item.pullRequests.map((pr, i) => [i ? " " : "", prLink(item.repo, pr)])
          : "—",
      ),
      h("td", { class: "num" }, item.fixAttempts),
      h("td", { title: when(item.updatedAt) }, shortAgo(item.updatedAt)),
    ),
  );
}

/** The pause and backlog banners for a /status document. */
export function pauseBanners(pauses) {
  const banners = [];
  const clear = () => h("button", { type: "button", onclick: ACTIONS.clearPause }, "Clear pause");
  const banner = (kind, title, text, action) =>
    h(
      "div",
      { class: `banner ${kind}`, role: kind === "warn" ? "alert" : "status" },
      icon(kind === "warn" ? "alert" : "clock", { size: 18 }),
      h("div", { class: "grow" }, h("strong", {}, title), " ", text),
      action,
    );
  if (pauses.manual) {
    banners.push(
      banner(
        "warn",
        "Pickups paused from the dashboard.",
        "Work already in progress continues; no new issues are started.",
        h(
          "button",
          { type: "button", class: "primary", onclick: ACTIONS.resume },
          icon("play"),
          "Resume pickups",
        ),
      ),
    );
  }
  if (pauses.usageLimitUntil && new Date(pauses.usageLimitUntil) > new Date()) {
    banners.push(
      banner(
        "warn",
        pauses.reason === "auth" ? "Claude Code can't authenticate." : "Usage limit reached.",
        [
          `No runs start until ${when(pauses.usageLimitUntil)} (in ${until(pauses.usageLimitUntil)}). Backoff level ${pauses.backoffLevel}.`,
          pauses.reason === "auth"
            ? " Fix CLAUDE_CODE_OAUTH_TOKEN or ANTHROPIC_API_KEY and redeploy (that lifts the pause), or clear it to retry now."
            : null,
        ],
        clear(),
      ),
    );
  }
  if (pauses.pickupsUntil && new Date(pauses.pickupsUntil) > new Date()) {
    banners.push(
      banner(
        "info",
        "Close to the usage limit.",
        `New issues wait until ${when(pauses.pickupsUntil)} (in ${until(pauses.pickupsUntil)}).`,
        clear(),
      ),
    );
  }
  if (pauses.ciBusy)
    banners.push(banner("info", "CI is backed up.", "Runs start again once Actions has room."));
  return banners;
}

/** Segmented control of links (period pickers, board/list). */
export function segmented(label, options, current) {
  return h(
    "nav",
    { class: "segmented", "aria-label": label },
    options.map((o) =>
      h(
        "a",
        {
          href: o.href,
          class: o.value === current ? "on" : "",
          "aria-current": o.value === current ? "true" : undefined,
        },
        o.icon ? icon(o.icon, { size: 14 }) : null,
        o.label,
      ),
    ),
  );
}

export const repoName = (repo) => repoLink(repo);
