// The live pipeline board: Up next → Working → In review → Blocked.
//
// Cards are keyed by "owner/repo#n" and kept across refreshes. When a card
// changes lane, arrives or leaves, the patch runs as a view transition and
// every card (each with its own view-transition-name) glides to its new place.
// A held issue that leaves the board is looked up once: if it finished, its
// card flashes a "Done" stamp before it goes.

import { h, fill, setVar, slug } from "./dom.js";
import { icon } from "./icons.js";
import { api, giteaIssueUrl, giteaPrUrl, prLink } from "./api.js";
import { duration, plural, shortAgo, when } from "./format.js";
import { tween, withTransition } from "./motion.js";
import { assignHint } from "./ui.js";

const LANES = [
  { id: "queue", title: "Up next", icon: "queue", empty: "Nothing waiting." },
  { id: "working", title: "Working", icon: "bolt", empty: "Idle. Nothing in progress." },
  { id: "in-review", title: "In review", icon: "pr", empty: "No PRs waiting on review." },
  { id: "blocked", title: "Blocked", icon: "alert", empty: "Nothing blocked." },
];
const LANE_CAP = 8;
const LEAVE_MS = 1800;

const keyOf = (repo, n) => `${repo}#${n}`;

/**
 * A board element and its update(status). `repo` narrows it to one project;
 * `compact` drops the repo name from cards.
 */
export function createBoard({ repo = null, compact = false } = {}) {
  /** key → { el, lane, item } */
  const cards = new Map();
  /** key → leaving card element */
  const leaving = new Map();
  const lanes = new Map();
  let first = true;
  let lastStatus = null;

  const el = h(
    "div",
    { class: "board" },
    LANES.map((lane) => {
      const count = h("span", { class: "lane-count" }, "0");
      const list = h("div", { class: "lane-list" });
      const ribbon = h(
        "div",
        { class: "lane-ribbon", hidden: true },
        icon("pause", { size: 13 }),
        "Pickups paused",
      );
      const section = h(
        "section",
        { class: `lane lane-${lane.id}`, "aria-label": lane.title },
        h(
          "header",
          { class: "lane-head" },
          icon(lane.icon, { size: 15 }),
          h("h3", {}, lane.title),
          count,
        ),
        ribbon,
        list,
      );
      lanes.set(lane.id, { ...lane, section, count, list, ribbon });
      return section;
    }),
  );

  // Elapsed timers on live cards tick every second between refreshes.
  const ticker = setInterval(() => {
    for (const t of el.querySelectorAll(".elapsed[data-since]")) {
      t.textContent = duration(Date.now() - Number(t.dataset.since));
    }
    for (const t of el.querySelectorAll(".upd[data-at]")) t.textContent = shortAgo(t.dataset.at);
  }, 1000);

  function items(status) {
    const mine = (r) => repo === null || r === repo;
    const out = [];
    const held = new Set();
    for (const w of status.work.filter((w) => mine(w.repo))) {
      const key = keyOf(w.repo, w.issue);
      held.add(key);
      out.push({ key, lane: w.state, kind: "work", repo: w.repo, n: w.issue, work: w });
    }
    for (const q of status.queue.items.filter((q) => mine(q.repo))) {
      const key = keyOf(q.repo, q.number);
      if (!held.has(key))
        out.push({ key, lane: "queue", kind: "queue", repo: q.repo, n: q.number, queue: q });
    }
    const running = new Map(
      status.running.filter((r) => mine(r.repo)).map((r) => [keyOf(r.repo, r.issue), r]),
    );
    for (const item of out) item.run = running.get(item.key) ?? null;
    return out;
  }

  function renderCard(cardEl, item) {
    const { repo: r, n } = item;
    const w = item.work;
    const q = item.queue;
    const title = w?.title ?? q?.title ?? null;
    const detail = `#/work/${r}/${n}`;
    // Unchanged cards keep their DOM, so running animations never restart.
    const sig = JSON.stringify([item.lane, w, q, item.run?.phase, item.run?.startedAt]);
    if (cardEl.dataset.sig === sig) return;
    cardEl.dataset.sig = sig;
    cardEl.className = `bcard lane-${item.lane}${item.run ? " live" : ""}`;
    cardEl.dataset.key = item.key;
    const titleHref =
      item.kind === "work" ? detail : q?.pullRequest ? giteaPrUrl(r, n) : giteaIssueUrl(r, n);
    const external = item.kind === "queue";
    fill(
      cardEl,
      h(
        "div",
        { class: "bcard-top" },
        compact ? null : h("a", { class: "bcard-repo", href: `#/projects/${r}` }, r),
        h("span", { class: "bcard-num" }, q?.pullRequest ? `!${n}` : `#${n}`),
        q && q.priority !== "normal"
          ? h("span", { class: `prio ${q.priority}` }, q.priority)
          : null,
        q?.pullRequest ? h("span", { class: "tag" }, icon("pr", { size: 12 }), "PR") : null,
      ),
      h(
        "a",
        {
          class: "bcard-title",
          href: titleHref,
          target: external ? "_blank" : undefined,
          rel: external ? "noreferrer" : undefined,
          title: title ?? undefined,
        },
        title ?? h("span", { class: "untitled" }, `Issue #${n}`),
      ),
      w
        ? h(
            "div",
            { class: "bcard-meta" },
            w.branch
              ? h(
                  "span",
                  { class: "branch", title: w.branch },
                  icon("branch", { size: 12 }),
                  w.branch,
                )
              : null,
            w.pullRequests.length
              ? h(
                  "span",
                  { class: "prs" },
                  w.pullRequests.map((pr) => prLink(r, pr)),
                )
              : null,
            w.fixAttempts > 0
              ? h("span", { class: "fixes" }, plural(w.fixAttempts, "fix", "fixes"))
              : null,
            item.run
              ? null
              : h(
                  "span",
                  { class: "upd", title: when(w.updatedAt), dataset: { at: w.updatedAt } },
                  shortAgo(w.updatedAt),
                ),
          )
        : null,
      item.run
        ? h(
            "div",
            { class: "bcard-live" },
            h("span", { class: "pulse", "aria-hidden": "true" }),
            h("span", { class: "phase" }, item.run.phase),
            h(
              "span",
              {
                class: "elapsed",
                dataset: { since: String(new Date(item.run.startedAt).getTime()) },
              },
              duration(Date.now() - new Date(item.run.startedAt).getTime()),
            ),
          )
        : null,
    );
    setVar(cardEl, "view-transition-name", `card-${slug(item.key)}`);
  }

  function place(next) {
    for (const lane of lanes.values()) {
      const laneItems = next.filter((i) => i.lane === lane.id);
      const shown = laneItems.slice(0, LANE_CAP);
      const nodes = shown.map((i) => cards.get(i.key).el);
      for (const leavingEl of leaving.values())
        if (leavingEl.dataset.lane === lane.id) nodes.unshift(leavingEl);
      if (nodes.length === 0) {
        const teach = lane.id === "queue" && next.length === 0 && repo === null;
        lane.emptyEl ??= h("div", { class: "lane-empty" }, h("p", {}, lane.empty));
        lane.hintEl ??= h("p", { class: "hint" }, assignHint());
        if (teach) lane.emptyEl.append(lane.hintEl);
        else lane.hintEl.remove();
        nodes.push(lane.emptyEl);
      }
      if (laneItems.length > LANE_CAP) {
        lane.moreEl ??= h("a", { class: "lane-more", href: "#/work" });
        lane.moreEl.textContent = `+${laneItems.length - LANE_CAP} more`;
        nodes.push(lane.moreEl);
      }
      // Re-inserting a node restarts its animations: only touch lanes that changed.
      const current = [...lane.list.children];
      if (current.length !== nodes.length || current.some((child, i) => child !== nodes[i])) {
        lane.list.replaceChildren(...nodes);
      }
      lane.section.classList.toggle("is-empty", laneItems.length === 0);
      tween(lane.count, laneItems.length, (v) => String(Math.round(v)));
    }
  }

  /** Re-place every card from the latest status, as one board transition. */
  const settle = () => withTransition("board", () => place(items(lastStatus)), { flip: allCards });

  async function farewell(key, prior) {
    // A queue ticket that leaves without being picked up just goes: no ghost.
    if (prior.item.kind !== "work") return;
    const cardEl = prior.el;
    cardEl.dataset.lane = prior.lane;
    leaving.set(key, cardEl);
    cardEl.classList.remove("live");
    let outcome;
    try {
      const data = await api(`/api/work/${prior.item.repo}/${prior.item.n}`);
      const state = data.work?.state;
      outcome = state === "done" || state === "abandoned" ? state : "gone";
    } catch {
      outcome = "gone";
    }
    if (leaving.get(key) !== cardEl) return;
    if (outcome === "gone") {
      leaving.delete(key);
      if (el.isConnected) void settle();
      return;
    }
    cardEl.classList.add("leaving", `left-${outcome}`);
    cardEl.append(
      h(
        "div",
        { class: "stamp", role: "status" },
        icon(outcome === "done" ? "check" : "stop", { size: 16 }),
        outcome === "done" ? "Done" : "Dropped",
      ),
    );
    setTimeout(() => {
      if (leaving.get(key) !== cardEl) return;
      leaving.delete(key);
      if (el.isConnected) void settle();
    }, LEAVE_MS);
  }

  const allCards = () => [...el.querySelectorAll(".bcard")];

  function update(status) {
    lastStatus = status;
    const next = items(status);
    const nextKeys = new Set(next.map((i) => i.key));
    let moved = false;

    for (const [key, prior] of cards) {
      if (nextKeys.has(key)) continue;
      cards.delete(key);
      if (!first) {
        moved = true;
        void farewell(key, prior);
      }
    }
    for (const item of next) {
      // Back before its farewell finished (a state flicker): drop the ghost, so
      // two cards never share a view-transition-name.
      leaving.get(item.key)?.remove();
      leaving.delete(item.key);
      const prior = cards.get(item.key);
      if (!prior) {
        if (!first) moved = true;
        const cardEl = h("article", { class: "bcard" });
        renderCard(cardEl, item);
        cards.set(item.key, { el: cardEl, lane: item.lane, item });
      } else {
        if (prior.lane !== item.lane) moved = true;
        renderCard(prior.el, item);
        prior.lane = item.lane;
        prior.item = item;
      }
    }

    const paused = Boolean(
      status.pauses.manual ||
      (status.pauses.usageLimitUntil && new Date(status.pauses.usageLimitUntil) > new Date()),
    );
    const queueLane = lanes.get("queue");
    queueLane.ribbon.hidden = !paused;
    el.classList.toggle("paused", paused);

    if (moved) void settle();
    else place(next);
    first = false;
  }

  return { el, update, teardown: () => clearInterval(ticker) };
}
