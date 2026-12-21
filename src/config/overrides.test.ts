import { describe, expect, it, vi } from "vitest";

import { buildConfig, ConfigError, readConfigLayers } from "./load.js";
import {
  applyConfig,
  ConfigManager,
  sourceOf,
  validateOverrides,
  type Overrides,
} from "./overrides.js";

const ENV = {
  GITEA_URL: "https://gitea.example.com",
  GITEA_TOKEN: "token-123456789",
  BOT_USERNAME: "bot",
  HUMAN_REVIEWER: "human",
  REPOS: "org/a",
  CONFIG_FILE: "/etc/dispatcher.yaml",
  POLL_INTERVAL_S: "90",
  CLAUDE_MODEL: "sonnet",
};

const FILE = `
pollIntervalS: 120
maxFixAttempts: 5
mergeStyle: squash
routing:
  phases:
    rebase: { model: haiku }
`;

const layers = () => readConfigLayers({ env: ENV, readFile: () => FILE });

describe("layering", () => {
  it("puts dashboard overrides above env, and env above the file", () => {
    const l = layers();
    expect(buildConfig(l, {}).pollIntervalS).toBe(90);
    expect(buildConfig(l, {}).maxFixAttempts).toBe(5);
    expect(buildConfig(l, { pollIntervalS: 30, maxFixAttempts: 1 })).toMatchObject({
      pollIntervalS: 30,
      maxFixAttempts: 1,
    });
    expect(sourceOf(l, {}, "pollIntervalS")).toBe("env");
    expect(sourceOf(l, {}, "maxFixAttempts")).toBe("file");
    expect(sourceOf(l, {}, "ciMaxQueue")).toBe("default");
    expect(sourceOf(l, { ciMaxQueue: 4 }, "ciMaxQueue")).toBe("dashboard");
  });

  it("replaces a whole value at an override's key, and null clears an optional one", () => {
    const config = buildConfig(layers(), {
      routing: { phases: { implement: { model: "opus" } } },
      mergeStyle: null,
    });
    // The file's rebase rule and env's CLAUDE_MODEL are gone: routing was replaced as a whole.
    expect(config.routing.phases).toEqual({ implement: { model: "opus" } });
    expect(config.routing.default.model).toBeUndefined();
    expect(config.mergeStyle).toBeUndefined();
  });

  it("validates overrides with the same schema and refinements", () => {
    expect(() => buildConfig(layers(), { "rateLimit.backoffMaxMin": 1 })).toThrow(
      /RATE_LIMIT_BACKOFF_MAX_MIN/,
    );
    expect(() => buildConfig(layers(), { watchedRepos: ["a"] })).toThrow(/owner\/repo/);
  });

  it("leaves the layers untouched", () => {
    const l = layers();
    buildConfig(l, { "routing.phases": {} });
    expect(l.file.routing).toEqual({ phases: { rebase: { model: "haiku" } } });
  });
});

describe("validateOverrides", () => {
  it("accepts editable keys only", () => {
    expect(validateOverrides({ pollIntervalS: 30, mergeStyle: null })).toEqual({
      pollIntervalS: 30,
      mergeStyle: null,
    });
    expect(() => validateOverrides({ "gitea.token": "x" })).toThrow(ConfigError);
    expect(() => validateOverrides({ "claude.permissionMode": "auto" })).toThrow(
      /can't be changed/,
    );
    expect(() => validateOverrides({ pollIntervalS: null })).toThrow(/can't be cleared/);
    expect(() => validateOverrides([1])).toThrow(/JSON object/);
  });
});

describe("applyConfig", () => {
  it("updates the live object in place and reports what changed", () => {
    const l = layers();
    const live = buildConfig(l, {});
    const rateLimit = live.rateLimit;
    const changed = applyConfig(
      live,
      buildConfig(l, { "rateLimit.backoffBaseMin": 30, mergeStyle: null, pollIntervalS: 90 }),
    );
    expect(changed).toEqual(["mergeStyle", "rateLimit.backoffBaseMin"]);
    expect(live.rateLimit).toBe(rateLimit);
    expect(rateLimit.backoffBaseMin).toBe(30);
    expect("mergeStyle" in live).toBe(false);
  });
});

describe("ConfigManager", () => {
  it("saves and applies only valid documents", () => {
    const l = layers();
    const live = buildConfig(l, {});
    const save = vi.fn();
    const onChange = vi.fn();
    const manager = new ConfigManager({ layers: l, live, overrides: {}, save, onChange });

    expect(() => manager.update({ pollIntervalS: 1 })).toThrow(ConfigError);
    expect(save).not.toHaveBeenCalled();
    expect(live.pollIntervalS).toBe(90);

    expect(manager.update({ pollIntervalS: 45 })).toEqual(["pollIntervalS"]);
    expect(save).toHaveBeenCalledWith({ pollIntervalS: 45 });
    expect(onChange).toHaveBeenCalledWith(["pollIntervalS"]);
    expect(manager.view().editable.find((e) => e.key === "pollIntervalS")).toMatchObject({
      value: 45,
      source: "dashboard",
      env: "POLL_INTERVAL_S",
    });
    expect(manager.view().configFile).toBe("/etc/dispatcher.yaml");
  });
});

describe("ConfigManager project setup", () => {
  function manage(
    options: { env?: Record<string, string>; file?: string; overrides?: Overrides } = {},
  ) {
    const l = readConfigLayers({
      env: { ...ENV, ...options.env },
      readFile: () => options.file ?? FILE,
    });
    const overrides = validateOverrides(options.overrides ?? {});
    const live = buildConfig(l, overrides);
    const save = vi.fn();
    const onChange = vi.fn();
    const manager = new ConfigManager({ layers: l, live, overrides, save, onChange });
    return { manager, live, save, onChange };
  }

  it("watches and unwatches a repo without touching env's list", () => {
    const { manager, live, save, onChange } = manage();
    expect(manager.setWatched("me/site.com", true)).toEqual(["watchedRepos"]);
    expect(live.watchedRepos).toEqual(["me/site.com"]);
    expect(live.repos).toEqual(["org/a"]);
    expect(onChange).toHaveBeenCalledWith(["watchedRepos"]);
    expect(manager.watchState("Me/Site.com")).toEqual({
      watched: true,
      pinned: false,
      source: "dashboard",
      key: "watchedRepos",
    });
    expect(manager.setWatched("me/site.com", true)).toEqual([]);
    manager.setWatched("me/site.com", false);
    expect(save).toHaveBeenLastCalledWith({ watchedRepos: [] });
    expect(manager.watchState("me/site.com").watched).toBe(false);
  });

  it("pins repos selected by env or the file", () => {
    const { manager } = manage({ env: { REPOS: "org/a,all/*", ORGS: "team" } });
    expect(manager.watchState("org/a")).toMatchObject({ pinned: true, source: "env" });
    expect(manager.watchState("all/x")).toMatchObject({ pinned: true, key: "repos" });
    expect(manager.watchState("team/x")).toMatchObject({ pinned: true, key: "orgs" });
    expect(() => manager.setWatched("org/a", false)).toThrow(/REPOS \(env\)/);
    expect(() => manager.setWatched("team/x", false)).toThrow(/ORGS \(env\)/);

    const fromFile = manage({ env: { REPOS: "" }, file: "repos: [org/f]" }).manager;
    expect(fromFile.watchState("org/f")).toMatchObject({ pinned: true, source: "file" });
  });

  it("switches off a repo from a list saved on the Config page", () => {
    const { manager, live } = manage({ overrides: { repos: ["org/x", "org/y"] } });
    expect(manager.watchState("org/x")).toMatchObject({ pinned: false, source: "dashboard" });
    manager.setWatched("org/x", false);
    expect(live.repos).toEqual(["org/y"]);
    manager.setWatched("org/y", false);
    expect(live.repos).toEqual([]);
  });

  it("maps Bugsink projects under BUGSINK_PROJECTS, and applies it to the live config", () => {
    const { manager, live, onChange } = manage({
      env: { BUGSINK_PROJECTS: "4=org/a" },
      overrides: { "bugsink.projectMap": { 4: "org/other" } },
    });
    // env wins for an id in both.
    expect(live.bugsink.projects).toEqual({ 4: "org/a" });
    manager.mapBugsinkProject("5", "me/site.com");
    expect(live.bugsink.projects).toEqual({ 4: "org/a", 5: "me/site.com" });
    expect(onChange).toHaveBeenCalledWith(["bugsink.projectMap", "bugsink.projects"]);
    expect(manager.bugsinkMapping()).toEqual({
      4: { repo: "org/a", pinned: true, source: "env" },
      5: { repo: "me/site.com", pinned: false, source: "dashboard" },
    });
    expect(() => manager.mapBugsinkProject("4", null)).toThrow(/BUGSINK_PROJECTS/);
    manager.mapBugsinkProject("5", null);
    expect(live.bugsink.projects).toEqual({ 4: "org/a" });
  });

  it("keeps project setup out of the config document, and safe from saving it", () => {
    const { manager, live } = manage({ overrides: { pollIntervalS: 30 } });
    const stale = manager.view().overrides;
    manager.setWatched("org/b", true);

    expect(manager.view().overrides).toEqual({ pollIntervalS: 30 });
    expect(manager.view().editable.map((entry) => entry.key)).not.toContain("watchedRepos");
    manager.update({ ...stale, ciMaxQueue: 3 });
    expect(live).toMatchObject({ watchedRepos: ["org/b"], ciMaxQueue: 3, pollIntervalS: 30 });
  });

  it("patches single keys and resets others", () => {
    const { manager, live } = manage({ overrides: { pollIntervalS: 30, ciMaxQueue: 4 } });
    expect(manager.patch({ maxFixAttempts: 1 }, ["pollIntervalS"])).toEqual([
      "pollIntervalS",
      "maxFixAttempts",
    ]);
    expect(live).toMatchObject({ pollIntervalS: 90, ciMaxQueue: 4, maxFixAttempts: 1 });
    expect(() => manager.patch({ "gitea.token": "x" })).toThrow(ConfigError);
  });
});
