import type { IncomingMessage } from "node:http";

import { ConfigError } from "../config/load.js";
import type { ConfigManager } from "../config/overrides.js";
import { skipReason } from "../engine/repos.js";
import { silentLogger, type Logger } from "../log.js";
import { PROD_API_SECRET, SECRET_NAMES, type SecretStore } from "../secrets.js";
import type { StateStore } from "../state/store.js";
import type { DashboardAuth } from "./auth.js";
import type { Discovery } from "./discovery.js";
import {
  HttpError,
  isObject,
  ok,
  readJson,
  requireWrite,
  stringList,
  type Reply,
} from "./request.js";

/**
 * Setting projects up from the dashboard (#102): the repos and Bugsink
 * projects the bot's tokens can see, which repos to watch, and which repo
 * each Bugsink project's alerts go to. Changes are config overrides, so they
 * apply to the running dispatcher and survive a restart.
 */

export interface ProjectsApiDeps {
  auth: DashboardAuth;
  store: StateStore;
  configManager?: ConfigManager | undefined;
  discovery?: Discovery | undefined;
  secrets?: SecretStore | undefined;
  log?: Logger | undefined;
}

const REPO = /^[\w.-]+\/[\w.-]+$/;

/** Handle a project setup request, or undefined if no route matches. */
export async function handleProjectsApi(
  deps: ProjectsApiDeps,
  request: IncomingMessage,
  url: URL,
): Promise<Reply | undefined> {
  const { method = "GET" } = request;
  const path = url.pathname;
  const log = deps.log ?? silentLogger;
  const refresh = url.searchParams.get("refresh") === "1";

  if (path === "/api/discovery/repos" && method === "GET") {
    return ok({ repos: await repoList(deps, refresh) });
  }

  if (path === "/api/discovery/bugsink" && method === "GET") {
    return ok(await bugsinkList(deps, refresh));
  }

  const watch = /^\/api\/projects\/([\w.-]+\/[\w.-]+)\/watch$/.exec(path)?.[1];
  if (watch !== undefined && method === "PUT") {
    requireWrite(deps, request);
    const body = await readJson(request);
    const watched = isObject(body) ? body.watched : undefined;
    if (typeof watched !== "boolean") throw new HttpError(400, "watched must be true or false");
    const manager = managerOf(deps);
    const changed = edit(() => manager.setWatched(watch, watched));
    log.info("repo watch changed from the dashboard", { dashboard: true, repo: watch, watched });
    return ok({ changed, repo: watch, ...manager.watchState(watch) });
  }

  const settings = /^\/api\/projects\/([\w.-]+\/[\w.-]+)\/settings$/.exec(path)?.[1];
  if (settings !== undefined && method === "GET") {
    return ok(projectSettings(deps, settings));
  }
  if (settings !== undefined && method === "PUT") {
    requireWrite(deps, request);
    const body = await readJson(request);
    const input = isObject(body) ? body : {};
    const manager = managerOf(deps);
    const changed = edit(() =>
      manager.updateProject(settings, input.set ?? {}, stringList(input.reset)),
    );
    log.info("project settings changed from the dashboard", {
      dashboard: true,
      repo: settings,
      changed,
    });
    return ok({ changed, project: projectSettings(deps, settings) });
  }

  const secret = /^\/api\/projects\/([\w.-]+\/[\w.-]+)\/secrets\/(\w+)$/.exec(path);
  if (secret !== null && (method === "PUT" || method === "DELETE")) {
    const [, repo = "", name = ""] = secret;
    if (!SECRET_NAMES.includes(name)) return undefined;
    requireWrite(deps, request);
    const { secrets } = deps;
    if (secrets === undefined) throw new HttpError(404, "secrets are not available");
    if (method === "DELETE") {
      secrets.clear(repo, name);
      log.info("secret cleared from the dashboard", { dashboard: true, repo, secret: name });
    } else {
      const body = await readJson(request);
      const value = isObject(body) ? body.value : undefined;
      const url = managerOf(deps).productionUrl(repo);
      if (url === undefined) throw new HttpError(400, "save a base URL first");
      edit(() => {
        secrets.set(repo, name, value, url);
        return [];
      });
      log.info("secret set from the dashboard", { dashboard: true, repo, secret: name });
    }
    return ok(secretView(deps, repo));
  }

  const checks = /^\/api\/projects\/([\w.-]+\/[\w.-]+)\/checks$/.exec(path)?.[1];
  if (checks !== undefined && method === "GET") {
    const { discovery } = deps;
    if (discovery === undefined) throw new HttpError(404, "check contracts are not available");
    const load = await upstream("Gitea", () => discovery.checks(checks));
    if (load.kind !== "found") return ok(load);
    // Not its `env`: a repo may have put values there that don't belong on a page.
    const { steps, toolchain, services } = load.contract;
    return ok({ kind: "found", steps, toolchain, services: Object.keys(services) });
  }

  const project = /^\/api\/bugsink\/projects\/(\d+)$/.exec(path)?.[1];
  if (project !== undefined && method === "PUT") {
    requireWrite(deps, request);
    const body = await readJson(request);
    const repo = isObject(body) ? body.repo : undefined;
    if (repo !== null && (typeof repo !== "string" || !REPO.test(repo))) {
      throw new HttpError(400, "repo must be owner/repo, or null to unmap");
    }
    const manager = managerOf(deps);
    const changed = edit(() => manager.mapBugsinkProject(project, repo));
    log.info("bugsink project mapped from the dashboard", { dashboard: true, project, repo });
    return ok({ changed, id: Number(project), mapping: manager.bugsinkMapping()[project] ?? null });
  }

  return undefined;
}

const projectSettings = (deps: ProjectsApiDeps, repo: string) => ({
  ...managerOf(deps).project(repo),
  secrets: secretView(deps, repo),
});

/** Whether secrets can be stored and which are set. Never a value. */
function secretView(deps: ProjectsApiDeps, repo: string) {
  const { secrets } = deps;
  if (secrets === undefined) return null;
  return {
    state: secrets.state,
    reason: secrets.reason,
    prodApiToken: secrets.status(repo, PROD_API_SECRET, managerOf(deps).productionUrl(repo)),
  };
}

/** Every repo the token can see, plus ones named in the config that it can't. */
async function repoList(deps: ProjectsApiDeps, refresh: boolean) {
  const { discovery } = deps;
  if (discovery === undefined) throw new HttpError(404, "repo discovery is not available");
  const manager = managerOf(deps);
  const found = await upstream("Gitea", () => discovery.repos(refresh));
  const rows = found.map((repo) => ({
    repo: repo.full_name,
    /** Why it can't be worked on, or null. */
    reason:
      skipReason(repo) ?? (repo.permissions?.push === false ? "the bot has no write access" : null),
  }));
  const seen = new Set(rows.map(({ repo }) => repo.toLowerCase()));
  // A renamed or deleted repo must still show, or it could never be switched off.
  for (const repo of new Set(manager.namedRepos())) {
    if (!seen.has(repo.toLowerCase()))
      rows.push({ repo, reason: "not listed for the bot's token" });
  }
  return rows
    .sort((a, b) => a.repo.localeCompare(b.repo))
    .map((row) => ({
      ...row,
      ...manager.watchState(row.repo),
      holding: deps.store.activeIssue(row.repo),
    }));
}

/** Every Bugsink project the token can see, plus mapped ids that it can't. */
async function bugsinkList(deps: ProjectsApiDeps, refresh: boolean) {
  const list = deps.discovery?.bugsinkProjects;
  const manager = managerOf(deps);
  if (list === undefined) return { configured: false, projects: [] };
  const found = await upstream("Bugsink", () => list(refresh));
  const mapping = manager.bugsinkMapping();
  const seen = new Set(found.map(({ id }) => String(id)));
  const projects = [
    ...found.map(({ id, name }) => ({ id, name, mapping: mapping[String(id)] ?? null })),
    ...Object.entries(mapping)
      .filter(([id]) => !seen.has(id))
      .map(([id, entry]) => ({ id: Number(id), name: null, mapping: entry })),
  ];
  return { configured: true, projects };
}

function managerOf(deps: ProjectsApiDeps): ConfigManager {
  if (deps.configManager === undefined) throw new HttpError(404, "config editing is not available");
  return deps.configManager;
}

/** Report a Gitea or Bugsink failure as theirs, so the page can say so and offer a retry. */
async function upstream<T>(name: string, load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HttpError(502, `couldn't read from ${name}: ${detail}`);
  }
}

function edit(change: () => string[]): string[] {
  try {
    return change();
  } catch (error) {
    if (error instanceof ConfigError) throw new HttpError(400, error.message);
    throw error;
  }
}
