import { ConfigError, getAt, isTree, setAt, type ConfigLayers, type Tree } from "./load.js";
import { deployTarget, EFFORT_LEVELS, type Config } from "./schema.js";

/**
 * Settings for one project, edited on its own page (#102). They're stored as
 * two override documents of their own, holding only the fields that were set:
 *
 *   projects:               { "owner/repo": { deploy: { timeoutMin: 45 } } }
 *   bugsink.projectTriage:  { "5": { ignorePatterns: ["AbortError"] } }
 *
 * and merged field by field over the maps the rest of the code reads
 * (`deploy.repos`, `prodApi.repos`, `routing.repos`, `bugsink.triage.projects`).
 * Editing one field of one repo therefore leaves every other repo, and every
 * other field, to the config file. A null field is unset, and a null section is
 * off for that repo, whatever the layers below say.
 */

export const PROJECTS_KEY = "projects";
export const TRIAGE_KEY = "bugsink.projectTriage";

export type SectionName = "deploy" | "prodApi" | "routing";
type AnySection = SectionName | "triage";

export interface FieldSpec {
  field: string;
  label: string;
  /** `lines` is a list entered one per line, for values that may contain commas. */
  type: "string" | "int" | "enum" | "lines";
  help: string;
  options?: readonly string[];
  min?: number;
}

export const PROJECT_FIELDS: Record<AnySection, readonly FieldSpec[]> = {
  deploy: [
    {
      field: "workflow",
      label: "Deploy workflow",
      type: "string",
      help: "Workflow file, e.g. publish.yml, whose run for the merge commit must succeed",
    },
    {
      field: "healthUrls",
      label: "Health URLs",
      type: "lines",
      help: "One per line; each must answer 2xx once deployed",
    },
    {
      field: "versionUrl",
      label: "Version URL",
      type: "string",
      help: "A URL whose JSON reports the deployed commit",
    },
    {
      field: "versionField",
      label: "Version field",
      type: "string",
      help: "The JSON field holding the commit",
    },
    {
      field: "timeoutMin",
      label: "Timeout",
      type: "int",
      min: 1,
      help: "Minutes after the merge before a step still waiting counts as failed",
    },
    {
      field: "errorWatchMin",
      label: "Error watch",
      type: "int",
      min: 0,
      help: "Minutes after the merge to watch Bugsink before calling the deploy clean",
    },
  ],
  prodApi: [
    {
      field: "baseUrl",
      label: "Base URL",
      type: "string",
      help: "The production API Claude may read from",
    },
    {
      field: "tokenEnv",
      label: "Token variable",
      type: "string",
      help: "The PROD_API_TOKEN_<NAME> variable holding a key with no write scope; never the key itself",
    },
    {
      field: "notes",
      label: "Notes",
      type: "string",
      help: "What the API offers, for Claude: endpoints, what to check first",
    },
  ],
  routing: [
    { field: "model", label: "Model", type: "string", help: "A model alias or ID" },
    {
      field: "effort",
      label: "Effort",
      type: "enum",
      options: EFFORT_LEVELS,
      help: "Reasoning effort for this repo's runs",
    },
    {
      field: "maxTurns",
      label: "Turn limit",
      type: "int",
      min: 1,
      help: "Turns before a run is stopped",
    },
  ],
  triage: [
    {
      field: "ignorePatterns",
      label: "Ignore patterns",
      type: "lines",
      help: "Errors to acknowledge and drop: one regular expression per line, on top of the global ones",
    },
    {
      field: "configPatterns",
      label: "Config patterns",
      type: "lines",
      help: "Errors a person fixes by setting a value: one regular expression per line, on top of the global ones",
    },
    {
      field: "burstWindowMin",
      label: "Burst window",
      type: "int",
      min: 0,
      help: "Minutes within which alerts with the same cause share one issue",
    },
  ],
};

const SECTIONS = ["deploy", "prodApi", "routing"] as const;

/** Where each section's per-repo (or per-project) map lives in the config, and the override key it's part of. */
const PLACES: Record<AnySection, { path: readonly string[]; key: string }> = {
  deploy: { path: ["deploy", "repos"], key: "deploy.repos" },
  prodApi: { path: ["prodApi", "repos"], key: "prodApi.repos" },
  routing: { path: ["routing", "repos"], key: "routing" },
  triage: { path: ["bugsink", "triage", "projects"], key: "bugsink.triage" },
};

const REPO = /^[\w.-]+\/[\w.-]+$/;

/** Merge the project documents into a raw config tree, before it's validated. */
export function applyProjectSettings(tree: Tree, overrides: Readonly<Tree>): void {
  for (const [repo, sections] of entriesOf(overrides[PROJECTS_KEY], PROJECTS_KEY)) {
    if (!REPO.test(repo)) throw new ConfigError(`${repo}: expected owner/repo`);
    for (const [name, value] of entriesOf(sections, repo)) {
      const section = SECTIONS.find((known) => known === name);
      if (section === undefined) throw new ConfigError(`${repo}: unknown section ${name}`);
      mergeSection(tree, section, repo, value);
    }
  }
  for (const [id, value] of entriesOf(overrides[TRIAGE_KEY], TRIAGE_KEY)) {
    if (!/^\d+$/.test(id)) throw new ConfigError(`${id}: expected a Bugsink project id`);
    mergeSection(tree, "triage", id, value);
  }
}

function mergeSection(tree: Tree, section: AnySection, name: string, value: unknown): void {
  const path = [...PLACES[section].path, name];
  const below = getAt(tree, path);
  const merged: Tree = value === null || !isTree(below) ? {} : { ...below };
  if (value !== null) {
    for (const [field, set] of entriesOf(value, `${name} ${section}`)) {
      if (!PROJECT_FIELDS[section].some((spec) => spec.field === field)) {
        throw new ConfigError(`${name}: unknown ${section} setting ${field}`);
      }
      if (set === null) Reflect.deleteProperty(merged, field);
      else merged[field] = structuredClone(set);
    }
  }
  // An empty entry isn't the same as none: for deploy it would mean "follow with defaults".
  if (Object.keys(merged).length > 0) setAt(tree, path, merged);
  else {
    const map = getAt(tree, PLACES[section].path);
    if (isTree(map)) Reflect.deleteProperty(map, name);
  }
}

function entriesOf(value: unknown, what: string): [string, unknown][] {
  if (value === undefined) return [];
  if (!isTree(value)) throw new ConfigError(`${what} must be an object`);
  return Object.entries(value);
}

// --- Viewing ----------------------------------------------------------------

export interface FieldView extends FieldSpec {
  value: unknown;
  source: "default" | "file" | "dashboard";
  /** Set on the project page, so it can be reset there. */
  own: boolean;
  /** What applies when nothing sets it, e.g. the global model. */
  fallback: unknown;
}

export interface SectionView {
  /** Whether the repo has an entry at all. */
  enabled: boolean;
  /** Turned off here, whatever the config file says. */
  off: boolean;
  /** The file or the Config page has an entry of its own. */
  inherited: boolean;
  fields: FieldView[];
}

export interface ProjectView {
  repo: string;
  sections: Record<SectionName, SectionView>;
  /** Triage per Bugsink project mapped to the repo. */
  triage: ({ id: string } & SectionView)[];
}

export function projectView(
  layers: ConfigLayers,
  overrides: Readonly<Tree>,
  live: Config,
  repo: string,
): ProjectView {
  const section = (name: AnySection, key: string) =>
    sectionView(layers, overrides, live, name, key);
  return {
    repo,
    sections: {
      deploy: section("deploy", repo),
      prodApi: section("prodApi", repo),
      routing: section("routing", repo),
    },
    triage: Object.entries(live.bugsink.projects)
      .filter(([, mapped]) => mapped === repo)
      .map(([id]) => ({ id, ...section("triage", id) })),
  };
}

function sectionView(
  layers: ConfigLayers,
  overrides: Readonly<Tree>,
  live: Config,
  section: AnySection,
  name: string,
): SectionView {
  const { path, key } = PLACES[section];
  const own =
    section === "triage"
      ? getAt(overrides, [TRIAGE_KEY, name])
      : getAt(overrides, [PROJECTS_KEY, name, section]);
  // An override from the Config page replaces the file's whole value at its key.
  const fromConfigPage = Object.hasOwn(overrides, key);
  const below = fromConfigPage
    ? getAt({ value: overrides[key] }, ["value", ...path.slice(key.split(".").length), name])
    : getAt(layers.file, [...path, name]);
  const current = getAt(live, [...path, name]);
  const fallback = fallbacks(live, section);
  return {
    enabled: isTree(current),
    off: own === null,
    inherited: isTree(below),
    fields: PROJECT_FIELDS[section].map((spec) => {
      const isOwn = isTree(own) && Object.hasOwn(own, spec.field);
      const source =
        isOwn || own === null
          ? "dashboard"
          : isTree(below) && below[spec.field] !== undefined
            ? fromConfigPage
              ? "dashboard"
              : "file"
            : "default";
      return {
        ...spec,
        value: (isTree(current) ? current[spec.field] : undefined) ?? null,
        source,
        own: isOwn,
        fallback: fallback[spec.field] ?? null,
      };
    }),
  };
}

function fallbacks(live: Config, section: AnySection): Tree {
  switch (section) {
    case "deploy":
      return deployTarget.parse({});
    case "prodApi":
      return {};
    case "routing":
      return live.routing.default;
    case "triage":
      return { burstWindowMin: live.bugsink.triage.burstWindowMin };
  }
}

// --- Editing ----------------------------------------------------------------

/**
 * The override documents after an edit to one project. `set` holds sections
 * (`{ deploy: { timeoutMin: 45 }, triage: { "5": { … } } }`; null turns a
 * section off), `reset` names what to hand back to the config file: `deploy`,
 * `deploy.timeoutMin`, `triage.5`, `triage.5.burstWindowMin`.
 */
export function editProject(
  overrides: Readonly<Tree>,
  live: Config,
  repo: string,
  set: unknown,
  reset: readonly string[],
): Tree {
  const projects = structuredClone(treeOr(overrides[PROJECTS_KEY]));
  const triage = structuredClone(treeOr(overrides[TRIAGE_KEY]));
  const mine = treeOr(projects[repo]);
  const checkId = (id: string) => {
    if (live.bugsink.projects[id] !== repo) {
      throw new ConfigError(`Bugsink project ${id} isn't mapped to ${repo}`);
    }
  };

  for (const path of reset) {
    const [head = "", ...rest] = path.split(".");
    const [doc, name, field] =
      head === "triage" ? [triage, rest[0], rest[1]] : [mine, head, rest[0]];
    if (name === undefined) throw new ConfigError(`${path}: expected triage.<project id>`);
    if (head === "triage") checkId(name);
    if (field === undefined) Reflect.deleteProperty(doc, name);
    else if (isTree(doc[name])) Reflect.deleteProperty(doc[name], field);
  }
  const merge = (doc: Tree, name: string, value: unknown) => {
    doc[name] =
      value === null
        ? null
        : { ...treeOr(doc[name]), ...Object.fromEntries(entriesOf(value, name)) };
  };
  for (const [name, value] of entriesOf(set, "set")) {
    if (name !== "triage") {
      if (!SECTIONS.some((known) => known === name)) {
        throw new ConfigError(`unknown section ${name}`);
      }
      merge(mine, name, value);
      continue;
    }
    for (const [id, fields] of entriesOf(value, "triage")) {
      checkId(id);
      merge(triage, id, fields);
    }
  }

  projects[repo] = withoutEmpty(mine);
  return { [PROJECTS_KEY]: withoutEmpty(projects), [TRIAGE_KEY]: withoutEmpty(triage) };
}

const treeOr = (value: unknown): Tree => (isTree(value) ? value : {});

const withoutEmpty = (tree: Tree): Tree =>
  Object.fromEntries(
    Object.entries(tree).filter(([, value]) => !isTree(value) || Object.keys(value).length > 0),
  );
