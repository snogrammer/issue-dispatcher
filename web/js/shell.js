// The navy rail: health, version and the session controls.

import { h, fill } from "./dom.js";
import { icon } from "./icons.js";
import { api, hostOf, session } from "./api.js";
import { duration } from "./format.js";

export function renderHealth(status) {
  const el = document.getElementById("health");
  if (!el) return;
  if (!status) {
    fill(el, h("span", { class: "dot bad" }), h("span", {}, "Unreachable"));
    return;
  }
  const ok = status.health.ok;
  fill(
    el,
    h("span", { class: `dot ${ok ? "ok" : "bad"}` }),
    h("span", {}, ok ? "Healthy" : `Stale ${duration(status.health.staleSeconds * 1000)}`),
    h("span", { class: "muted ver" }, `v${status.version ?? session?.version ?? "?"}`),
  );
}

export function renderSession() {
  const el = document.getElementById("session");
  fill(
    el,
    session?.homeUrl
      ? h(
          "a",
          { href: session.homeUrl, rel: "noreferrer" },
          icon("back", { size: 14 }),
          hostOf(session.homeUrl),
        )
      : null,
    h(
      "button",
      {
        type: "button",
        class: "rail-button",
        onclick: async () => {
          await api("/api/logout", { method: "POST" }).catch(() => {});
          location.assign("/");
        },
      },
      icon("logout", { size: 15 }),
      "Log out",
    ),
  );
}

/** Rail nav icons, drawn from the icon set rather than written into the HTML. */
export function decorateNav() {
  for (const link of document.querySelectorAll(".nav a[data-icon]")) {
    link.prepend(icon(link.dataset.icon, { size: 17 }));
  }
  const hint = document.getElementById("palette-hint");
  if (hint) {
    const mac = /Mac|iPhone|iPad/.test(navigator.platform);
    hint.prepend(icon("search", { size: 15 }));
    hint.querySelector("kbd").textContent = mac ? "⌘K" : "Ctrl K";
  }
}
