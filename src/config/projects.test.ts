import { describe, expect, it, vi } from "vitest";

import { silentLogger } from "../log.js";
import { withSavedOverrides } from "../main.js";
import { buildConfig, ConfigError, readConfigLayers } from "./load.js";
import { ConfigManager, validateOverrides, type Overrides } from "./overrides.js";

const SITE = "me/site.com";
const FILE = `
deploy:
  repos:
    ${SITE}: { workflow: publish.yml, timeoutMin: 20 }
    org/other: { healthUrls: ["https://other.example.com/up"] }
prodApi:
  repos:
    ${SITE}: { baseUrl: "https://site.example.com/api", tokenEnv: PROD_API_TOKEN_SITE }
routing:
  repos:
    ${SITE}: { model: opus }
bugsink:
  triage:
    burstWindowMin: 15
    projects:
      "5": { ignorePatterns: [AbortError] }
`;

function manage(overrides: Overrides = {}, file = FILE) {
  const layers = readConfigLayers({
    env: {
      GITEA_URL: "https://gitea.example.com",
      GITEA_TOKEN: "token-123456789",
      BOT_USERNAME: "bot",
      HUMAN_REVIEWER: "human",
      BUGSINK_PROJECTS: `5=${SITE},6=org/other`,
      CONFIG_FILE: "/etc/dispatcher.yaml",
    },
    readFile: () => file,
  });
  const live = buildConfig(layers, validateOverrides(overrides));
  const save = vi.fn();
  const manager = new ConfigManager({ layers, live, overrides, save });
  const field = (section: "deploy" | "prodApi" | "routing", name: string, repo = SITE) =>
    manager.project(repo).sections[section].fields.find((f) => f.field === name);
  return { manager, live, save, field, layers };
}

describe("project settings", () => {
  it("shows existing file and Config page settings with their source, changing nothing", () => {
    const { field, manager } = manage();
    expect(field("deploy", "workflow")).toMatchObject({ value: "publish.yml", source: "file" });
    expect(field("deploy", "errorWatchMin")).toMatchObject({ source: "default", fallback: 10 });
    expect(field("prodApi", "baseUrl")).toMatchObject({ source: "file", own: false });
    expect(field("routing", "model")).toMatchObject({ value: "opus", source: "file" });
    expect(manager.project(SITE).triage).toMatchObject([
      { id: "5", fields: [{ value: ["AbortError"], source: "file" }, {}, { fallback: 15 }] },
    ]);
    expect(manager.project("org/new").sections.deploy).toMatchObject({
      enabled: false,
      inherited: false,
    });

    const json = manage({ "deploy.repos": { [SITE]: { timeoutMin: 9 } } });
    expect(json.field("deploy", "timeoutMin")).toMatchObject({
      value: 9,
      source: "dashboard",
      own: false,
    });
    // The Config page's value replaced the file's map.
    expect(json.field("deploy", "workflow")).toMatchObject({ value: null, source: "default" });

    const routing = manage({ routing: { repos: { [SITE]: { effort: "low" } } } });
    expect(routing.field("routing", "effort")).toMatchObject({ value: "low", source: "dashboard" });
  });

  it("edits one field of one repo and leaves everything else to the file", () => {
    const { manager, live, save, field } = manage();
    const other = structuredClone(live.deploy.repos["org/other"]);
    expect(manager.updateProject(SITE, { deploy: { timeoutMin: 45 } }, [])).toEqual([
      "deploy.repos",
    ]);
    expect(live.deploy.repos[SITE]).toMatchObject({ workflow: "publish.yml", timeoutMin: 45 });
    expect(live.deploy.repos["org/other"]).toEqual(other);
    expect(field("deploy", "timeoutMin")).toMatchObject({ source: "dashboard", own: true });
    expect(field("deploy", "workflow")).toMatchObject({ source: "file", own: false });
    expect(save).toHaveBeenLastCalledWith({
      projects: { [SITE]: { deploy: { timeoutMin: 45 } } },
      "bugsink.projectTriage": {},
    });
  });

  it("tells resetting a field from unsetting it", () => {
    const { manager, live, save } = manage();
    manager.updateProject(SITE, { deploy: { workflow: null } }, []);
    expect(live.deploy.repos[SITE]?.workflow).toBeUndefined();
    manager.updateProject(SITE, {}, ["deploy.workflow"]);
    expect(live.deploy.repos[SITE]?.workflow).toBe("publish.yml");
    expect(save).toHaveBeenLastCalledWith({ projects: {}, "bugsink.projectTriage": {} });
  });

  it("turns a section off and back on", () => {
    const { manager, live } = manage();
    manager.updateProject(SITE, { deploy: null }, []);
    expect(live.deploy.repos).not.toHaveProperty([SITE]);
    expect(manager.project(SITE).sections.deploy).toMatchObject({ off: true, inherited: true });
    manager.updateProject(SITE, {}, ["deploy"]);
    expect(live.deploy.repos[SITE]).toMatchObject({ timeoutMin: 20 });
  });

  it("doesn't follow deploys because the last field was cleared", () => {
    const { manager, live } = manage();
    manager.updateProject("org/new", { deploy: { timeoutMin: 5 } }, []);
    expect(live.deploy.repos["org/new"]).toBeDefined();
    manager.updateProject("org/new", { deploy: { timeoutMin: null } }, []);
    expect(live.deploy.repos).not.toHaveProperty(["org/new"]);
  });

  it("edits triage only for the project's own Bugsink projects", () => {
    const { manager, live } = manage();
    manager.updateProject(SITE, { triage: { 5: { burstWindowMin: 0 } } }, []);
    expect(live.bugsink.triage.projects[5]).toMatchObject({
      burstWindowMin: 0,
      ignorePatterns: ["AbortError"],
    });
    expect(() => manager.updateProject(SITE, { triage: { 6: {} } }, [])).toThrow(/isn't mapped/);
    expect(() => manager.updateProject(SITE, {}, ["triage.6"])).toThrow(/isn't mapped/);
  });

  it.each([
    [{ deploy: { nope: 1 } }, /unknown deploy setting nope/],
    [{ other: {} }, /unknown section other/],
    [{ deploy: { timeoutMin: 0 } }, /timeoutMin/],
    [{ prodApi: { tokenEnv: "GITEA_TOKEN" } }, /PROD_API_TOKEN_/],
    [{ triage: { 5: { ignorePatterns: ["("] } } }, /regular expression/],
    [{ deploy: 3 }, /must be an object/],
  ])("rejects %j without saving", (set, message) => {
    const { manager, live, save } = manage();
    const before = structuredClone(live);
    expect(() => manager.updateProject(SITE, set, [])).toThrow(message);
    expect(() => manager.updateProject(SITE, set, [])).toThrow(ConfigError);
    expect(save).not.toHaveBeenCalled();
    expect(live).toEqual(before);
  });

  it("survives a save from a stale Config page", () => {
    const { manager, live } = manage();
    const stale = manager.view().overrides;
    manager.updateProject(SITE, { routing: { effort: "high" } }, []);
    manager.update({ ...stale, pollIntervalS: 30 });
    expect(live.routing.repos[SITE]).toEqual({ model: "opus", effort: "high" });
    expect(manager.view().overrides).toEqual({ pollIntervalS: 30 });
  });

  it("keeps watched repos when project settings stop being valid", () => {
    const saved = {
      watchedRepos: ["org/new"],
      projects: { [SITE]: { prodApi: { notes: "GET /settings" } } },
    };
    expect(manage(saved).live.prodApi.repos[SITE]?.notes).toBe("GET /settings");
    // The file entry those notes belonged to is gone.
    const { layers } = manage({}, "pollIntervalS: 60");
    const { config, overrides } = withSavedOverrides(
      layers,
      buildConfig(layers, {}),
      saved,
      silentLogger,
    );
    expect(config.watchedRepos).toEqual(["org/new"]);
    expect(overrides).not.toHaveProperty("projects");
  });
});
