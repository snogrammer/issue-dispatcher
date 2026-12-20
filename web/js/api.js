// The dashboard's JSON API, the session, toasts and links into Gitea.

import { h, fill } from "./dom.js";
import { icon } from "./icons.js";

/** @type {{ authenticated: boolean, homeUrl: string | null, analytics: { src: string, domain: string | null } | null, configEditable: boolean, version: string, giteaUrl: string, botUsername: string, humanReviewer: string } | null} */
export let session = null;

/** The last /status document any page fetched (the palette searches it). */
export let lastStatus = null;

/** Repaint the current page; set by the router. */
export const hooks = { refresh: () => {} };

export async function api(path, { method = "GET", body } = {}) {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = await response.json().catch(() => ({}));
  // Logged out elsewhere, or the token was rotated: the server now serves the
  // landing page in place of the dashboard.
  if (response.status === 401) location.reload();
  if (!response.ok) {
    const error = new Error(data.error ?? `${response.status} ${response.statusText}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function fetchStatus() {
  lastStatus = await api("/status");
  return lastStatus;
}

export async function loadSession() {
  try {
    session = await api("/api/session");
  } catch {
    session = null;
  }
  if (session && !session.authenticated) location.reload();
  return session;
}

// --- Toasts ---------------------------------------------------------------------

const toastEl = () => document.getElementById("toast");
let toastTimer = 0;

export function toast(message, bad = false) {
  const el = toastEl();
  fill(el, icon(bad ? "alert" : "check"), h("span", {}, message));
  el.className = bad ? "toast bad" : "toast";
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), bad ? 6000 : 3000);
}

/** Run a write and report the outcome. */
export async function write(label, path, options = { method: "POST" }) {
  try {
    const result = await api(path, options);
    toast(label);
    return result;
  } catch (error) {
    toast(error.message, true);
    throw error;
  }
}

/** A control action: run it, then repaint (errors were already shown). */
export const act = (label, path) => () =>
  write(label, path).then(
    () => hooks.refresh(),
    () => {},
  );

export const ACTIONS = {
  pollNow: act("Polling now", "/api/actions/poll-now"),
  pause: act("Pickups paused", "/api/actions/pause-pickups"),
  resume: act("Pickups resumed", "/api/actions/resume-pickups"),
  clearPause: act("Usage pause cleared", "/api/actions/clear-usage-pause"),
};

// --- Links into Gitea and the dashboard ---------------------------------------------

const giteaBase = () => session?.giteaUrl ?? "";
const external = (href, ...children) =>
  h("a", { href, target: "_blank", rel: "noreferrer", class: "ext" }, ...children);

export const giteaRepoUrl = (repo) => `${giteaBase()}/${repo}`;
export const giteaIssueUrl = (repo, n) => `${giteaBase()}/${repo}/issues/${n}`;
export const giteaPrUrl = (repo, n) => `${giteaBase()}/${repo}/pulls/${n}`;

export const repoLink = (repo, text = repo) => h("a", { href: `#/projects/${repo}` }, text);
export const giteaLink = (href, label = "Open in Gitea") =>
  external(href, icon("external", { label }));
export const issueLink = (repo, issue, text = `#${issue}`) =>
  external(giteaIssueUrl(repo, issue), text);
export const prLink = (repo, pr) => external(giteaPrUrl(repo, pr), `!${pr}`);
export const workLink = (repo, issue, text = `#${issue}`) =>
  h("a", { href: `#/work/${repo}/${issue}` }, text);

export const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};
