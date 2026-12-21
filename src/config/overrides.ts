import { ENV_VARS } from "./env.js";
import { buildConfig, ConfigError, getAt, isTree, type ConfigLayers, type Tree } from "./load.js";
import {
  editProject,
  PROJECTS_KEY,
  projectView,
  TRIAGE_KEY,
  type ProjectView,
} from "./projects.js";
import { EFFORT_LEVELS, type Config } from "./schema.js";

/**
 * Config changes made from the dashboard. They are stored in the state
 * database as a flat map of key → value (`"rateLimit.backoffBaseMin": 20`)
 * and layered over the YAML file and env, so a value set in the UI wins.
 *
 * Only runtime knobs are editable, and every one of them is applied to the
 * running process without a restart: the engine, PR lifecycle and governor
 * read the shared config object on every use, so `applyConfig` updates it in
 * place. Identity (Gitea URL, bot, reviewer, label prefix), paths, the status
 * server, the Claude binary and permission mode, and secrets stay env/file
 * only: changing those safely means restarting, and some of them are exactly
 * what a stolen dashboard session must not be able to touch.
 */

export type Overrides = Record<string, unknown>;

export type EditableType = "int" | "number" | "bool" | "enum" | "list" | "json";

export interface EditableKey {
  key: string;
  type: EditableType;
  group: "Polling" | "Merging" | "Rate limits" | "Claude runs" | "Repos" | "Bugsink" | "Logging";
  help: string;
  options?: readonly string[];
  min?: number;
  max?: number;
  /** Can be cleared (null) to fall back to its default. */
  nullable?: true;
  /**
   * Edited from the Projects page, not the Config page: left out of the config
   * view, and kept when a saved override document doesn't mention it.
   */
  managed?: true;
}

const MERGE_STYLES = ["merge", "rebase", "rebase-merge", "squash", "fast-forward-only"] as const;
const LOG_LEVELS = ["trace", "debug", "info", "warn", "error", "fatal"] as const;

export const EDITABLE_KEYS: readonly EditableKey[] = [
  {
    key: "pollIntervalS",
    type: "int",
    group: "Polling",
    min: 10,
    help: "Seconds between reconcile passes",
  },
  {
    key: "maxConcurrentSessions",
    type: "int",
    group: "Polling",
    min: 1,
    help: "Claude sessions running at once, across all repos. Lowering it never stops a run.",
  },
  {
    key: "ciMaxQueue",
    type: "int",
    group: "Polling",
    min: 1,
    help: "Don't start runs while this many Actions runs are queued or running",
  },
  {
    key: "digestHourUtc",
    type: "int",
    group: "Merging",
    min: 0,
    max: 23,
    help: "UTC hour when the day's non-blocking questions are posted as one digest issue per repo",
  },
  {
    key: "maxFixAttempts",
    type: "int",
    group: "Merging",
    min: 0,
    help: "CI/review fix rounds before asking the human",
  },
  {
    key: "requireCi",
    type: "bool",
    group: "Merging",
    help: "Never auto-merge a PR that reports no CI status",
  },
  {
    key: "mergeStyle",
    type: "enum",
    group: "Merging",
    options: MERGE_STYLES,
    nullable: true,
    help: "Unset uses each repo's default merge style",
  },
  {
    key: "ciNoStatusTimeoutMin",
    type: "int",
    group: "Merging",
    min: 1,
    help: "Minutes without any CI status before filing a question issue",
  },
  {
    key: "rateLimit.backoffBaseMin",
    type: "int",
    group: "Rate limits",
    min: 1,
    help: "Pause after a usage limit with no reset time, doubling each time",
  },
  {
    key: "rateLimit.backoffMaxMin",
    type: "int",
    group: "Rate limits",
    min: 1,
    help: "Cap for that backoff (at least the base)",
  },
  {
    key: "rateLimit.pickupThreshold",
    type: "number",
    group: "Rate limits",
    min: 0,
    max: 1,
    help: "Stop picking up new issues once a usage window is this full",
  },
  {
    key: "claude.timeoutMin",
    type: "int",
    group: "Claude runs",
    min: 1,
    help: "Wall-clock limit per Claude run (applies to runs started afterwards)",
  },
  {
    key: "claude.maxBudgetUsd",
    type: "number",
    group: "Claude runs",
    min: 0,
    nullable: true,
    help: "Per-run spending cap (API-key billing); unset for none",
  },
  {
    key: "routing",
    type: "json",
    group: "Claude runs",
    help: `Model/effort/turn routing: default, phases, repos, modelLabels. Efforts: ${EFFORT_LEVELS.join(", ")}`,
  },
  {
    key: "deploy.repos",
    type: "json",
    group: "Repos",
    help: "Post-merge follow-through per owner/repo: workflow, healthUrls, versionUrl, versionField, timeoutMin, errorWatchMin",
  },
  {
    key: "prodApi.repos",
    type: "json",
    group: "Repos",
    help: "Read-only production API per owner/repo: baseUrl, tokenEnv (a PROD_API_TOKEN_<NAME> variable holding a key with no write scope), notes",
  },
  {
    key: "repos",
    type: "list",
    group: "Repos",
    help: "owner/repo names to watch",
  },
  { key: "orgs", type: "list", group: "Repos", help: "Orgs whose repos are discovered" },
  {
    key: "watchedRepos",
    type: "list",
    group: "Repos",
    managed: true,
    help: "Repos switched on from the Projects page",
  },
  {
    key: "bugsink.projectMap",
    type: "json",
    group: "Bugsink",
    managed: true,
    help: "Bugsink project id to owner/repo, from the Projects page",
  },
  {
    key: PROJECTS_KEY,
    type: "json",
    group: "Repos",
    managed: true,
    help: "Settings per owner/repo, from its project page",
  },
  {
    key: TRIAGE_KEY,
    type: "json",
    group: "Bugsink",
    managed: true,
    help: "Triage per Bugsink project id, from the project page",
  },
  {
    key: "bugsink.enabled",
    type: "bool",
    group: "Bugsink",
    help: "File Gitea issues from Bugsink alerts; off, alerts are ignored",
  },
  {
    key: "bugsink.triage",
    type: "json",
    group: "Bugsink",
    help: "Triage before filing: configPatterns (for the human), ignorePatterns (dropped), burstWindowMin, projects.<id> (docs/bugsink.md)",
  },
  {
    key: "bugsink.maxRegressions",
    type: "int",
    group: "Bugsink",
    min: 0,
    help: "Regressions after a fix that get another attempt before the issue is frozen",
  },
  { key: "logLevel", type: "enum", group: "Logging", options: LOG_LEVELS, help: "Log threshold" },
];

const EDITABLE = new Map(EDITABLE_KEYS.map((entry) => [entry.key, entry]));

const isManaged = (key: string) => EDITABLE.get(key)?.managed === true;

/** Computed from editable keys rather than set directly, so applied to the live config with them. */
const DERIVED_KEYS = ["bugsink.projects"];

export function isEditable(key: string): boolean {
  return EDITABLE.has(key);
}

/**
 * Check the shape of an override document: an object whose keys are all
 * editable, with `null` only where a key can be cleared. Values are checked
 * by the config schema when the document is applied.
 */
export function validateOverrides(input: unknown): Overrides {
  if (!isTree(input)) throw new ConfigError("overrides must be a JSON object");
  for (const [key, value] of Object.entries(input)) {
    const entry = EDITABLE.get(key);
    if (entry === undefined) {
      throw new ConfigError(
        `${key} can't be changed from the dashboard; set it in env or the file`,
      );
    }
    if (value === null && entry.nullable !== true) {
      throw new ConfigError(`${key} can't be cleared; remove the override to use env/file`);
    }
  }
  return input;
}

export type Source = "default" | "file" | "env" | "dashboard";

/** Where the effective value at `key` came from: the highest layer that sets it. */
export function sourceOf(layers: ConfigLayers, overrides: Overrides, key: string): Source {
  if (Object.hasOwn(overrides, key)) return "dashboard";
  const path = key.split(".");
  if (getAt(layers.env, path) !== undefined) return "env";
  if (getAt(layers.file, path) !== undefined) return "file";
  return "default";
}

/**
 * Copy every editable value from `next` into `live` in place, keeping nested
 * objects (e.g. `rateLimit`, which the governor holds) the same instances.
 * Returns the keys whose value changed.
 */
export function applyConfig(live: Config, next: Config): string[] {
  const changed: string[] = [];
  for (const key of [...EDITABLE_KEYS.map((entry) => entry.key), ...DERIVED_KEYS]) {
    const path = key.split(".");
    const before = getAt(live, path);
    const after = getAt(next, path);
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    const parent = getAt(live, path.slice(0, -1)) ?? live;
    const last = path.at(-1);
    if (!isTree(parent) || last === undefined) continue;
    if (after === undefined) Reflect.deleteProperty(parent, last);
    else parent[last] = structuredClone(after);
    changed.push(key);
  }
  return changed;
}

export interface EditableView extends EditableKey {
  value: unknown;
  source: Source;
  /** The env var that also sets this key, if any. */
  env?: string;
}

export interface ReadOnlyView {
  key: string;
  env: string;
  value: unknown;
  source: Source;
  secret: boolean;
}

export interface ConfigView {
  configFile: string | null;
  editable: EditableView[];
  readOnly: ReadOnlyView[];
  overrides: Overrides;
}

export interface ConfigManagerOptions {
  layers: ConfigLayers;
  /** The config object the rest of the process holds; updated in place. */
  live: Config;
  overrides: Overrides;
  save: (overrides: Overrides) => void;
  onChange?: (changed: string[]) => void;
}

export interface WatchState {
  watched: boolean;
  /** Set by env, the file or an org entry, so the toggle can't change it. */
  pinned: boolean;
  source: Source | null;
  /** The config key that selects the repo. */
  key: "repos" | "orgs" | "watchedRepos" | null;
}

export interface BugsinkMapping {
  repo: string;
  pinned: boolean;
  source: Source;
}

const unmanaged = (overrides: Overrides): Overrides =>
  Object.fromEntries(Object.entries(overrides).filter(([key]) => !isManaged(key)));

/** Owns the dashboard overrides: shows where each value comes from, validates and applies edits. */
export class ConfigManager {
  private overrides: Overrides;

  constructor(private readonly options: ConfigManagerOptions) {
    this.overrides = structuredClone(options.overrides);
  }

  view(): ConfigView {
    const { layers, live } = this.options;
    const tree = live as unknown as Tree;
    const envFor = (key: string) => ENV_VARS.find((v) => v.path.join(".") === key)?.name;
    const editable = EDITABLE_KEYS.filter((entry) => !entry.managed).map((entry) => {
      const env = envFor(entry.key);
      return {
        ...entry,
        value: getAt(tree, entry.key.split(".")) ?? null,
        source: sourceOf(layers, this.overrides, entry.key),
        ...(env === undefined ? {} : { env }),
      };
    });
    const readOnly = ENV_VARS.filter(
      ({ path }) =>
        !EDITABLE.has(path.join(".")) &&
        !DERIVED_KEYS.includes(path.join(".")) &&
        path[0] !== "routing",
    ).map((v) => {
      const key = v.path.join(".");
      const value = getAt(tree, v.path);
      return {
        key,
        env: v.name,
        value: v.secret === true ? (value === undefined ? null : "[redacted]") : (value ?? null),
        source: sourceOf(layers, {}, key),
        secret: v.secret === true,
      };
    });
    return {
      configFile: layers.configFile ?? null,
      editable,
      readOnly,
      overrides: structuredClone(unmanaged(this.overrides)),
    };
  }

  /**
   * Replace the override document, except managed keys it doesn't mention.
   * Nothing is saved or applied unless the resulting config is valid. Returns
   * the keys whose effective value changed.
   */
  update(input: unknown): string[] {
    const kept = Object.entries(this.overrides).filter(([key]) => isManaged(key));
    return this.commit({ ...Object.fromEntries(kept), ...validateOverrides(input) });
  }

  /**
   * Change some overrides and leave the rest alone, so a page loaded before
   * someone else's save can't undo it. `reset` drops overrides, going back to
   * env, the file or the default.
   */
  patch(set: unknown, reset: readonly string[] = []): string[] {
    const next = { ...this.overrides, ...validateOverrides(set) };
    for (const key of reset) Reflect.deleteProperty(next, key);
    return this.commit(next);
  }

  // --- Watched repos --------------------------------------------------------

  /** Whether a repo is selected for watching, by what, and whether the toggle may change it. */
  watchState(repo: string): WatchState {
    const { live } = this.options;
    const name = repo.toLowerCase();
    const owner = name.split("/")[0] ?? "";
    const listed = (names: readonly string[], want: string) =>
      names.some((entry) => entry.toLowerCase() === want);

    if (listed(live.orgs, owner)) {
      return { watched: true, pinned: true, source: this.source("orgs"), key: "orgs" };
    }
    if (listed(live.repos, `${owner}/*`)) {
      return { watched: true, pinned: true, source: this.source("repos"), key: "repos" };
    }
    if (listed(live.repos, name)) {
      const source = this.source("repos");
      return { watched: true, pinned: source !== "dashboard", source, key: "repos" };
    }
    if (listed(live.watchedRepos, name)) {
      return {
        watched: true,
        pinned: false,
        source: this.source("watchedRepos"),
        key: "watchedRepos",
      };
    }
    return { watched: false, pinned: false, source: null, key: null };
  }

  /** Every repo named one by one (not through an org), so ones the token can't see still show. */
  namedRepos(): string[] {
    const { repos, watchedRepos } = this.options.live;
    return [...repos.filter((name) => !name.endsWith("/*")), ...watchedRepos];
  }

  setWatched(repo: string, on: boolean): string[] {
    const state = this.watchState(repo);
    if (state.pinned) {
      throw new ConfigError(
        state.source === "dashboard"
          ? `${repo} is watched through ${state.key ?? "repos"} on the Config page; change it there`
          : `${repo} is watched through ${state.key === "orgs" ? "ORGS" : "REPOS"} (${state.source ?? "env"}); change it there`,
      );
    }
    if (state.watched === on) return [];
    const { live } = this.options;
    if (on) return this.patch({ watchedRepos: [...live.watchedRepos, repo] });
    const without = (names: readonly string[]) =>
      names.filter((entry) => entry.toLowerCase() !== repo.toLowerCase());
    return this.patch({
      watchedRepos: without(live.watchedRepos),
      // A repo list saved on the Config page before the toggles existed.
      ...(Object.hasOwn(this.overrides, "repos") ? { repos: without(live.repos) } : {}),
    });
  }

  // --- Project settings -----------------------------------------------------

  /** One project's settings, each with its effective value and where it comes from. */
  project(repo: string): ProjectView {
    const { layers, live } = this.options;
    return projectView(layers, this.overrides, live, repo);
  }

  productionUrl(repo: string): string | undefined {
    return this.options.live.prodApi.repos[repo]?.baseUrl;
  }

  /** Change one project's settings; see `editProject` for the shape. */
  updateProject(repo: string, set: unknown, reset: readonly string[]): string[] {
    return this.patch(editProject(this.overrides, this.options.live, repo, set, reset));
  }

  // --- Bugsink mapping ------------------------------------------------------

  /** The repo each mapped Bugsink project goes to, and where that was set. */
  bugsinkMapping(): Record<string, BugsinkMapping> {
    const { layers, live } = this.options;
    const { projects, projectMap } = live.bugsink;
    const fixed = this.fixedBugsinkIds();
    return Object.fromEntries(
      Object.entries(projects).map(([id, repo]) => {
        const pinned = fixed.has(id) || !Object.hasOwn(projectMap, id);
        return [
          id,
          { repo, pinned, source: pinned ? sourceOf(layers, {}, "bugsink.projects") : "dashboard" },
        ];
      }),
    );
  }

  /** Map a Bugsink project to a repo, or unmap it with null. */
  mapBugsinkProject(id: string, repo: string | null): string[] {
    if (this.fixedBugsinkIds().has(id)) {
      throw new ConfigError(`Bugsink project ${id} is mapped by BUGSINK_PROJECTS; change it there`);
    }
    const next = { ...this.options.live.bugsink.projectMap };
    if (repo === null) Reflect.deleteProperty(next, id);
    else next[id] = repo;
    return this.patch({ "bugsink.projectMap": next });
  }

  /** Ids mapped by env or the file, which the dashboard can't change. */
  private fixedBugsinkIds(): Set<string> {
    const base = buildConfig(this.options.layers, { "bugsink.projectMap": {} });
    return new Set(Object.keys(base.bugsink.projects));
  }

  private source(key: string): Source {
    return sourceOf(this.options.layers, this.overrides, key);
  }

  private commit(overrides: Overrides): string[] {
    const next = buildConfig(this.options.layers, overrides);
    this.options.save(overrides);
    this.overrides = structuredClone(overrides);
    const changed = applyConfig(this.options.live, next);
    if (changed.length > 0) this.options.onChange?.(changed);
    return changed;
  }
}
