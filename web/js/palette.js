// The command palette (⌘K, Ctrl-K or "/"): jump to a page, project, issue or
// run, or run an action. Recent picks float to the top.

import { h, fill } from "./dom.js";
import { icon } from "./icons.js";
import { ACTIONS, fetchStatus, lastStatus, giteaRepoUrl } from "./api.js";
import { usd } from "./format.js";

const RECENT_KEY = "id.palette.recent";

const PAGES = [
  { label: "Overview", hint: "g o", href: "#/", icon: "overview" },
  { label: "Projects", hint: "g p", href: "#/projects", icon: "projects" },
  { label: "Activity", hint: "g a", href: "#/activity", icon: "activity" },
  { label: "Runs & costs", hint: "g r", href: "#/runs", icon: "runs" },
  { label: "Work list", hint: "g w", href: "#/work", icon: "list" },
  { label: "Config", hint: "g c", href: "#/config", icon: "config" },
  { label: "Logs", hint: "g l", href: "#/logs", icon: "logs" },
];

function items(status) {
  const out = PAGES.map((p) => ({ group: "Pages", ...p, run: () => (location.hash = p.href) }));
  if (status) {
    const paused = status.pauses.manual;
    out.push(
      { group: "Actions", label: "Poll now", icon: "refresh", run: ACTIONS.pollNow },
      paused
        ? { group: "Actions", label: "Resume pickups", icon: "play", run: ACTIONS.resume }
        : { group: "Actions", label: "Pause pickups", icon: "pause", run: ACTIONS.pause },
    );
    if (status.pauses.usageLimitUntil || status.pauses.pickupsUntil) {
      out.push({
        group: "Actions",
        label: "Clear usage pause",
        icon: "close",
        run: ACTIONS.clearPause,
      });
    }
    for (const w of status.work) {
      out.push({
        group: "Held work",
        label: `${w.repo} #${w.issue}${w.title ? ` ${w.title}` : ""}`,
        hint: w.state,
        icon: w.state === "blocked" ? "alert" : w.state === "in-review" ? "pr" : "bolt",
        run: () => (location.hash = `#/work/${w.repo}/${w.issue}`),
      });
    }
    for (const q of status.queue.items) {
      out.push({
        group: "Up next",
        label: `${q.repo} ${q.pullRequest ? "!" : "#"}${q.number} ${q.title}`,
        hint: q.priority === "normal" ? "" : q.priority,
        icon: "queue",
        run: () =>
          window.open(
            `${giteaRepoUrl(q.repo)}/${q.pullRequest ? "pulls" : "issues"}/${q.number}`,
            "_blank",
            "noreferrer",
          ),
      });
    }
    for (const repo of status.repos) {
      out.push({
        group: "Projects",
        label: repo,
        icon: "projects",
        run: () => (location.hash = `#/projects/${repo}`),
      });
    }
    for (const run of status.recentRuns) {
      out.push({
        group: "Recent runs",
        label: `Run ${run.id} · ${run.repo} #${run.issue} ${run.phase}`,
        hint: run.exit ? `${run.exit} ${usd(run.costUsd)}` : "running",
        icon: "runs",
        run: () => (location.hash = `#/work/${run.repo}/${run.issue}`),
      });
    }
  }
  return out;
}

/** Subsequence match with a score: consecutive and word-start hits rank higher. */
function score(query, text) {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (t.includes(q)) return 1000 - Math.min(t.indexOf(q), 500);
  let ti = 0;
  let total = 0;
  let streak = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found === -1) return 0;
    streak = found === ti ? streak + 1 : 0;
    total += 1 + streak * 2 + (found === 0 || /[\s/#!-]/.test(t[found - 1]) ? 3 : 0);
    ti = found + 1;
  }
  return total;
}

const recent = () => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
  } catch {
    return [];
  }
};
const remember = (label) => {
  try {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify([label, ...recent().filter((l) => l !== label)].slice(0, 6)),
    );
  } catch {
    /* Storage may be blocked; recents are a nicety. */
  }
};

export function setupPalette() {
  const dialog = document.getElementById("palette");
  const input = dialog.querySelector("input");
  const list = dialog.querySelector(".pal-list");
  let all = [];
  let shown = [];
  let active = 0;

  const paint = () => {
    const q = input.value.trim();
    const recents = recent();
    let scored = all
      .map((item) => ({ item, s: score(q, `${item.label} ${item.hint ?? ""} ${item.group}`) }))
      .filter((x) => x.s > 0);
    // Exact substring hits, when there are any, beat loose subsequence ones.
    if (scored.some((x) => x.s >= 500)) scored = scored.filter((x) => x.s >= 500);
    // Groups stay together, ordered by their best hit.
    const best = new Map();
    for (const x of scored) best.set(x.item.group, Math.max(best.get(x.item.group) ?? 0, x.s));
    shown = scored
      .sort((a, b) => best.get(b.item.group) - best.get(a.item.group) || b.s - a.s)
      .slice(0, 40)
      .map((x) => x.item);
    if (!q) {
      // Keep the groups in their natural order when nothing is typed, recents first.
      const rec = shown.filter((i) => recents.includes(i.label));
      shown = [
        ...rec.map((i) => ({ ...i, group: "Recent" })),
        ...all.filter((i) => !recents.includes(i.label)).slice(0, 30),
      ];
    }
    active = Math.min(active, Math.max(shown.length - 1, 0));
    let group = null;
    fill(
      list,
      shown.length === 0 ? h("li", { class: "pal-empty" }, `Nothing matches “${q}”.`) : null,
      shown.flatMap((item, i) => {
        const head =
          item.group !== group
            ? h("li", { class: "pal-group", role: "presentation" }, item.group)
            : null;
        group = item.group;
        return [
          head,
          h(
            "li",
            {
              class: `pal-item${i === active ? " on" : ""}`,
              role: "option",
              id: `pal-${i}`,
              "aria-selected": String(i === active),
              onmousemove: () => {
                if (active !== i) {
                  active = i;
                  mark();
                }
              },
              onclick: () => choose(i),
            },
            icon(item.icon ?? "dot", { size: 16 }),
            h("span", { class: "pal-label" }, item.label),
            item.hint ? h("span", { class: "pal-hint" }, item.hint) : null,
          ),
        ];
      }),
    );
    mark();
  };

  const mark = () => {
    for (const el of list.querySelectorAll(".pal-item")) {
      const on = el.id === `pal-${active}`;
      el.classList.toggle("on", on);
      el.setAttribute("aria-selected", String(on));
      if (on) el.scrollIntoView({ block: "nearest" });
    }
    input.setAttribute("aria-activedescendant", shown.length ? `pal-${active}` : "");
  };

  const choose = (i) => {
    const item = shown[i];
    if (!item) return;
    remember(item.label);
    dialog.close();
    item.run();
  };

  input.addEventListener("input", () => {
    active = 0;
    paint();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || (e.key === "n" && e.ctrlKey)) {
      e.preventDefault();
      active = Math.min(active + 1, shown.length - 1);
      mark();
    } else if (e.key === "ArrowUp" || (e.key === "p" && e.ctrlKey)) {
      e.preventDefault();
      active = Math.max(active - 1, 0);
      mark();
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(active);
    }
  });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });

  const open = async () => {
    if (dialog.open) return;
    all = items(lastStatus);
    input.value = "";
    active = 0;
    paint();
    dialog.showModal();
    input.focus();
    if (!lastStatus) {
      try {
        all = items(await fetchStatus());
        paint();
      } catch {
        /* Pages still work without status. */
      }
    }
  };

  document.getElementById("palette-hint")?.addEventListener("click", open);

  // Keyboard: ⌘K / Ctrl-K or "/" opens the palette; "g" then a letter jumps.
  let pendingG = 0;
  const JUMPS = {
    o: "#/",
    p: "#/projects",
    a: "#/activity",
    r: "#/runs",
    w: "#/work",
    c: "#/config",
    l: "#/logs",
  };
  document.addEventListener("keydown", (e) => {
    const typing = e.target.closest?.("input, textarea, select, [contenteditable]");
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (dialog.open) dialog.close();
      else void open();
      return;
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey || dialog.open) return;
    if (e.key === "/" || e.key === "?") {
      e.preventDefault();
      void open();
    } else if (e.key === "g") {
      pendingG = Date.now();
    } else if (pendingG && Date.now() - pendingG < 1200 && JUMPS[e.key]) {
      location.hash = JUMPS[e.key];
      pendingG = 0;
    } else {
      pendingG = 0;
    }
  });
}
