// Hash router. Each page renders to { nodes, refresh?, teardown? } (or plain
// nodes). Live pages refresh every 5 seconds: pages with a refresh() patch
// themselves in place (the overview's board animates); the rest re-render.

import { h } from "./dom.js";
import { hooks } from "./api.js";
import { withTransition } from "./motion.js";
import { renderHealth } from "./shell.js";
import { skeleton } from "./ui.js";
import { overviewPage, overviewSkeleton } from "./pages/overview.js";
import { projectsPage } from "./pages/projects.js";
import { projectPage } from "./pages/project.js";
import { projectSettingsPage } from "./pages/project-settings.js";
import { activityPage } from "./pages/activity.js";
import { workPage, workDetailPage } from "./pages/work.js";
import { runsPage } from "./pages/runs.js";
import { configPage } from "./pages/config.js";
import { logsPage } from "./pages/logs.js";

const REFRESH_MS = 5000;
const view = () => document.getElementById("view");

/** Cleanup for the page being shown (timers, event streams). */
let teardown = () => {};
/** Bumped on every navigation so a slow load can't paint over a newer page. */
let generation = 0;
let lastPage = null;
/** The page on screen, for hooks.refresh. */
let currentPage = null;

function parseHash() {
  const [path, qs] = location.hash.replace(/^#/, "").split("?");
  const parts = (path || "/").split("/").filter(Boolean);
  return { parts, query: new URLSearchParams(qs ?? "") };
}

/** Which page a hash shows: its nav entry, renderer, and whether it refreshes live. */
function resolve(parts) {
  const page = parts[0] ?? "overview";
  switch (page) {
    case "overview":
      return { nav: "overview", render: overviewPage, live: true, loading: overviewSkeleton };
    case "projects":
      // Not live: a refresh would throw away unsaved edits.
      if (parts.length === 4 && parts[3] === "settings")
        return { nav: "projects", render: projectSettingsPage, live: false };
      return parts.length >= 3
        ? { nav: "projects", render: projectPage, live: true }
        : { nav: "projects", render: projectsPage, live: true };
    case "activity":
      return { nav: "activity", render: activityPage, live: false };
    case "work":
      return parts.length === 4
        ? { nav: "overview", render: workDetailPage, live: true }
        : { nav: "overview", render: workPage, live: true };
    case "runs":
      return { nav: "runs", render: runsPage, live: false };
    case "config":
      return { nav: "config", render: configPage, live: false };
    case "logs":
      return { nav: "logs", render: async () => logsPage(), live: false };
    default:
      return {
        nav: null,
        render: async () => [
          h("h1", {}, "Not found"),
          h("p", {}, h("a", { href: "#/" }, "Back to the overview")),
        ],
        live: false,
      };
  }
}

const normalize = (result) =>
  Array.isArray(result) || result instanceof Node ? { nodes: result } : (result ?? { nodes: [] });
const flat = (nodes) => [nodes].flat(Infinity).filter(Boolean);

export async function route() {
  teardown();
  teardown = () => {};
  const gen = ++generation;
  const { parts, query } = parseHash();
  const page = resolve(parts);
  const ctx = { parts, query };
  const pageKey = `${page.nav}:${parts.slice(0, 4).join("/")}`;
  const samePage = pageKey === lastPage;
  lastPage = pageKey;

  for (const link of document.querySelectorAll(".nav a")) {
    const on = link.dataset.page === page.nav;
    link.classList.toggle("active", on);
    if (on) {
      link.setAttribute("aria-current", "page");
      // On phones the nav is a horizontal strip: keep the current page in view.
      const nav = link.parentElement;
      if (nav.scrollWidth > nav.clientWidth) {
        nav.scrollTo({ left: link.offsetLeft - 12, behavior: "smooth" });
      }
    } else link.removeAttribute("aria-current");
  }

  // Show a skeleton if the page takes a moment (never flashes on fast loads).
  const loadingTimer = setTimeout(() => {
    if (gen === generation) view().replaceChildren(...flat(page.loading?.() ?? [skeleton(6)]));
  }, 160);

  let current;
  try {
    current = normalize(await page.render(ctx));
  } catch (error) {
    clearTimeout(loadingTimer);
    if (gen !== generation) return;
    view().replaceChildren(
      h(
        "div",
        { class: "load-error" },
        h("h1", {}, "Couldn't load this page"),
        h("p", { class: "error" }, error.message),
        h("button", { type: "button", onclick: () => void route() }, "Try again"),
      ),
    );
    renderHealth(null);
    return;
  }
  clearTimeout(loadingTimer);
  if (gen !== generation) {
    current.teardown?.();
    return;
  }

  const swap = () => {
    view().replaceChildren(...flat(current.nodes));
    if (!samePage) window.scrollTo(0, 0);
  };
  // A new page cross-fades; a filter change on the same page just swaps.
  if (samePage) swap();
  else await withTransition("page", swap);
  if (!samePage) view().focus({ preventScroll: true });

  currentPage = current;
  let pageTeardown = current.teardown ?? (() => {});
  if (page.live) {
    let busy = false;
    const timer = setInterval(async () => {
      // Don't repaint under someone selecting text, or while hidden.
      if (busy || document.hidden || String(window.getSelection() ?? "") !== "") return;
      busy = true;
      try {
        if (current.refresh) {
          await current.refresh();
        } else {
          const next = normalize(await page.render(ctx));
          if (gen !== generation) {
            next.teardown?.();
            return;
          }
          const scroll = window.scrollY;
          pageTeardown();
          current = next;
          currentPage = next;
          pageTeardown = next.teardown ?? (() => {});
          view().replaceChildren(...flat(next.nodes));
          window.scrollTo(0, scroll);
        }
      } catch {
        renderHealth(null);
      } finally {
        busy = false;
      }
    }, REFRESH_MS);
    teardown = () => {
      clearInterval(timer);
      pageTeardown();
    };
  } else {
    teardown = () => pageTeardown();
  }
}

/** Repaint the current page now (after an action): in place when it can patch itself. */
hooks.refresh = async () => {
  if (currentPage?.refresh) {
    try {
      await currentPage.refresh();
      return;
    } catch {
      /* Fall back to a full render. */
    }
  }
  await route();
};
hooks.rerender = () => void route();
