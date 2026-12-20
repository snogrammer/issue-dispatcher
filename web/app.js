// IssueDispatcher dashboard: a small hash-routed app with no build step and
// no dependencies. Modules live in /js/; this is the entry point.
//
// The server only hands this out to a logged-in browser (others get
// landing.html), so there's no logged-out state here: once the session ends,
// reloading brings the landing page back.

import { loadAnalytics } from "/analytics.js";
import { loadSession, session } from "/js/api.js";
import { decorateNav, renderHealth, renderSession } from "/js/shell.js";
import { setupPalette } from "/js/palette.js";
import { route } from "/js/router.js";

decorateNav();
setupPalette();
window.addEventListener("hashchange", () => void route());
await loadSession();
loadAnalytics(session?.analytics);
renderSession();
void route();

/**
 * Keep the rail's health dot current on every page, not just the ones that
 * fetch /status. /healthz answers 503 with the same body when stale.
 */
async function refreshHealth() {
  try {
    const response = await fetch("/healthz");
    const health = await response.json();
    renderHealth({ health, version: session?.version ?? "?" });
  } catch {
    renderHealth(null);
  }
}
void refreshHealth();
setInterval(() => void refreshHealth(), 10_000);
