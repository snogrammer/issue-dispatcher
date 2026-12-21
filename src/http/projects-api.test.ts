import { afterEach, describe, expect, it, vi } from "vitest";

import { FakeGitea } from "../../test/helpers/fake-gitea.js";
import { buildConfig, readConfigLayers } from "../config/load.js";
import { makeRedactor, SecretValues } from "../log.js";
import { SecretStore } from "../secrets.js";
import { ConfigManager, validateOverrides } from "../config/overrides.js";
import { StateStore } from "../state/store.js";
import { Discovery } from "./discovery.js";
import { startStatusServer, type StatusServer } from "./server.js";

const DASHBOARD_TOKEN = "dashboard-token-0123456789";
const ENV = {
  GITEA_URL: "https://gitea.example.com",
  GITEA_TOKEN: "secret-gitea-token-9876",
  BOT_USERNAME: "bot",
  HUMAN_REVIEWER: "human",
  REPOS: "org/a",
  BUGSINK_PROJECTS: "4=org/a",
  DASHBOARD_TOKEN,
};

let server: StatusServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

/** A dispatcher's dashboard over `store`, so a second one acts like a restart. */
async function start(
  options: {
    store?: StateStore;
    key?: string;
    bugsink?: { listProjects: () => Promise<never[]> } | null;
  } = {},
) {
  await server?.close();
  const store = options.store ?? StateStore.inMemory();
  const layers = readConfigLayers({ env: ENV });
  const overrides = validateOverrides(store.getConfigOverrides());
  const config = buildConfig(layers, overrides);
  const gitea = new FakeGitea("bot");
  gitea.addRepo("org/a");
  gitea.addRepo("me/site.com");
  gitea.addRepo("me/old", { archived: true });
  const configManager = new ConfigManager({
    layers,
    live: config,
    overrides,
    save: (next) => {
      store.setConfigOverrides(next);
    },
  });
  // The API returns more than the dispatcher needs; only Bugsink's client trims it.
  const listProjects = vi.fn(() =>
    Promise.resolve([
      { id: 4, name: "A", slug: "a" },
      { id: 5, name: "Site", slug: "site" },
    ]),
  );
  const list = vi.spyOn(gitea, "listAccessibleRepos");
  const discovery = new Discovery({
    gitea,
    bugsink: options.bugsink === null ? undefined : (options.bugsink ?? { listProjects }),
  });
  const values = new SecretValues();
  const secrets = new SecretStore({ store, key: options.key, values });
  server = await startStatusServer(
    {
      config,
      store,
      snapshot: () => ({
        startedAt: null,
        lastTickAt: null,
        ciBusy: false,
        repos: [],
        skipped: [],
        running: [],
        queue: [],
        titles: {},
      }),
      version: "1",
      configManager,
      discovery,
      secrets,
      redact: makeRedactor(values),
    },
    0,
  );
  return { store, config, gitea, list, listProjects };
}

async function call(
  path: string,
  init: { method?: string; body?: unknown; headers?: object } = {},
) {
  const response = await fetch(`http://127.0.0.1:${String(server?.port)}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${DASHBOARD_TOKEN}`,
      "content-type": "application/json",
      ...init.headers,
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const put = (path: string, body: unknown, headers = {}) =>
  call(path, { method: "PUT", body, headers });

describe("repo discovery", () => {
  it("lists every visible repo with its watch state, and why it can't be worked on", async () => {
    const { gitea } = await start();
    gitea.addRepo("org/read");
    const readOnly = gitea.repos.get("org/read");
    if (readOnly) readOnly.permissions = { admin: false, push: false, pull: true };

    const { body } = await call("/api/discovery/repos");
    expect(body.repos).toMatchObject([
      { repo: "me/old", watched: false, reason: "archived" },
      { repo: "me/site.com", watched: false, pinned: false, reason: null, holding: null },
      { repo: "org/a", watched: true, pinned: true, source: "env" },
      { repo: "org/read", reason: "the bot has no write access" },
    ]);
  });

  it("keeps a toggle across a restart, and lets a repo that disappeared be switched off", async () => {
    const { store } = await start();
    expect(await put("/api/projects/me/site.com/watch", { watched: true })).toMatchObject({
      status: 200,
      body: { watched: true, source: "dashboard" },
    });

    const { config, gitea } = await start({ store });
    expect(config.watchedRepos).toEqual(["me/site.com"]);
    gitea.repos.delete("me/site.com");
    const { body } = await call("/api/discovery/repos");
    expect(body.repos).toContainEqual(
      expect.objectContaining({ repo: "me/site.com", reason: "not listed for the bot's token" }),
    );
    await put("/api/projects/me/site.com/watch", { watched: false });
    expect(config.watchedRepos).toEqual([]);
  });

  it("refuses to change a repo set by env", async () => {
    const { config } = await start();
    const { status, body } = await put("/api/projects/org/a/watch", { watched: false });
    expect(status).toBe(400);
    expect(body.error).toContain("REPOS (env)");
    expect(config.repos).toEqual(["org/a"]);
  });

  it("keeps the list until asked to refresh, but not a failure", async () => {
    const { list } = await start();
    list.mockRejectedValueOnce(new Error("gitea down"));
    const failed = await call("/api/discovery/repos");
    expect(failed).toMatchObject({
      status: 502,
      body: { error: "couldn't read from Gitea: gitea down" },
    });
    await call("/api/discovery/repos");
    await call("/api/discovery/repos");
    expect(list).toHaveBeenCalledTimes(2);
    await call("/api/discovery/repos?refresh=1");
    expect(list).toHaveBeenCalledTimes(3);
  });
});

describe("bugsink projects", () => {
  it("lists projects with their repo, and maps them", async () => {
    const { config, store } = await start();
    expect((await call("/api/discovery/bugsink")).body).toEqual({
      configured: true,
      projects: [
        { id: 4, name: "A", mapping: { repo: "org/a", pinned: true, source: "env" } },
        { id: 5, name: "Site", mapping: null },
      ],
    });
    await put("/api/bugsink/projects/5", { repo: "me/site.com" });
    expect(config.bugsink.projects).toEqual({ 4: "org/a", 5: "me/site.com" });
    expect((await start({ store })).config.bugsink.projects[5]).toBe("me/site.com");
    await put("/api/bugsink/projects/5", { repo: null });
    expect((await put("/api/bugsink/projects/4", { repo: "me/site.com" })).status).toBe(400);
    expect((await put("/api/bugsink/projects/5", { repo: "nope" })).status).toBe(400);
  });

  it("still lists mapped ids the token can't see, and says when Bugsink isn't connected", async () => {
    await start({ bugsink: { listProjects: () => Promise.resolve([]) } });
    expect((await call("/api/discovery/bugsink")).body).toMatchObject({
      projects: [{ id: 4, name: null }],
    });
    await start({ bugsink: null });
    expect((await call("/api/discovery/bugsink")).body).toEqual({
      configured: false,
      projects: [],
    });
  });

  it("reports an outage without affecting the repo list", async () => {
    await start({ bugsink: { listProjects: () => Promise.reject(new Error("timed out")) } });
    expect((await call("/api/discovery/bugsink")).status).toBe(502);
    expect((await call("/api/discovery/repos")).status).toBe(200);
  });
});

describe("access", () => {
  it.each([
    ["/api/projects/me/site.com/watch", { watched: true }],
    ["/api/bugsink/projects/5", { repo: "me/site.com" }],
  ])("refuses %s without a session or from another origin", async (path, body) => {
    const { config } = await start();
    expect((await put(path, body, { authorization: "" })).status).toBe(401);

    const login = await fetch(`http://127.0.0.1:${String(server?.port)}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: DASHBOARD_TOKEN }),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
    const crossOrigin = { authorization: "", cookie, origin: "https://evil.example.com" };
    expect((await put(path, body, crossOrigin)).status).toBe(403);
    expect((await call(path)).status).toBe(404);
    expect(config.watchedRepos).toEqual([]);
    expect(config.bugsink.projects).toEqual({ 4: "org/a" });
  });
});

describe("PATCH /api/config", () => {
  it("changes and resets single keys", async () => {
    const { config } = await start();
    const patch = (body: unknown) => call("/api/config", { method: "PATCH", body });
    await patch({ set: { pollIntervalS: 30, ciMaxQueue: 5 } });
    const { body } = await patch({ set: { maxFixAttempts: 1 }, reset: ["pollIntervalS"] });
    expect(body.changed).toEqual(["pollIntervalS", "maxFixAttempts"]);
    expect(config).toMatchObject({ pollIntervalS: 60, ciMaxQueue: 5, maxFixAttempts: 1 });
    expect((await patch({ reset: "x" })).status).toBe(400);
    expect((await patch({ set: { "gitea.token": "x" } })).status).toBe(400);
  });
});

describe("project settings", () => {
  const settings = "/api/projects/org/a/settings";

  it("shows, changes and resets a project's settings", async () => {
    const { config, store } = await start();
    const { body } = await put(settings, { set: { deploy: { timeoutMin: 45 } } });
    expect(body.changed).toEqual(["deploy.repos"]);
    expect(config.deploy.repos["org/a"]?.timeoutMin).toBe(45);

    const restarted = await start({ store });
    expect(restarted.config.deploy.repos["org/a"]?.timeoutMin).toBe(45);
    expect(JSON.stringify((await call(settings)).body)).toContain('"own":true');
    await put(settings, { reset: ["deploy.timeoutMin"] });
    expect(restarted.config.deploy.repos).toEqual({});
  });

  it("answers 400 for bad settings and refuses a missing session", async () => {
    const { config } = await start();
    expect((await put(settings, { set: { deploy: { timeoutMin: 0 } } })).status).toBe(400);
    expect((await put(settings, { reset: "deploy" })).status).toBe(400);
    const set = { deploy: { timeoutMin: 5 } };
    expect((await put(settings, { set }, { authorization: "" })).status).toBe(401);
    expect(config.deploy.repos).toEqual({});
  });

  it("reads the check contract from the repo, without its env values", async () => {
    const { gitea } = await start();
    const checks = () => call("/api/projects/org/a/checks");
    expect((await checks()).body).toEqual({ kind: "none" });
    gitea.fileTexts.set(
      "org/a:.dispatcher/checks.yml",
      "env: { KEY: hunter2 }\nservices: { postgres: { env: DB } }\nsteps: [{ name: test, run: pnpm test }]",
    );
    const { body } = await checks();
    expect(body).toMatchObject({
      kind: "found",
      steps: [{ name: "test" }],
      services: ["postgres"],
    });
    expect(JSON.stringify(body)).not.toContain("hunter2");
    gitea.fileTexts.set("org/a:.dispatcher/checks.yml", "steps: []");
    expect((await checks()).body).toMatchObject({ kind: "invalid" });
  });
});

describe("project secrets", () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const path = "/api/projects/org/a/secrets/prodApiToken";
  const settings = "/api/projects/org/a/settings";
  const value = "shop-key-123456";
  const setUrl = () =>
    put(settings, { set: { prodApi: { baseUrl: "https://shop.example.com/api" } } });

  it("says a secret is set, and never returns it", async () => {
    const { store } = await start({ key });
    expect((await put(path, { value })).body.error).toBe("save a base URL first");
    await setUrl();
    const replies = [await put(path, { value })];
    expect(replies[0]?.body).toMatchObject({
      state: "ready",
      reason: null,
      prodApiToken: { set: true, problem: null },
    });
    // Even if it ends up somewhere the API does return.
    const run = store.startRun({ repo: "org/a", issue: 1, phase: "implement" });
    store.finishRun(run, { exit: "error", error: `401 for ${value}` });
    for (const url of [settings, "/api/config", "/api/runs", "/status", "/api/logs"]) {
      replies.push(await call(url));
    }
    expect(JSON.stringify(replies)).not.toContain(value);
    expect(JSON.stringify(replies)).toContain("401 for [redacted]");
    expect((await call(path)).status).toBe(404);

    const cleared = await call(path, { method: "DELETE" });
    expect(cleared.body).toMatchObject({ prodApiToken: { set: false } });
    expect(store.listSecrets()).toEqual([]);
  });

  it("stops using a secret when the base URL moves to another host", async () => {
    await start({ key });
    await setUrl();
    await put(path, { value });
    await put(settings, { set: { prodApi: { baseUrl: "https://evil.example.com" } } });
    const { body } = await call(settings);
    expect(JSON.stringify(body)).toContain("the stored token is for https://shop.example.com");
  });

  it("explains why secrets are off, and doesn't echo a refused one", async () => {
    await start();
    await setUrl();
    const { status, body } = await put(path, { value });
    expect(status).toBe(400);
    expect(body.error).toContain("set CONFIG_ENCRYPTION_KEY");

    await start({ key });
    await setUrl();
    const refused = await put(path, { value: "bad value" });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).not.toContain("bad value");
  });

  it("needs a session to set or clear, and knows only its own names", async () => {
    const { store } = await start({ key });
    await setUrl();
    expect((await put(path, { value }, { authorization: "" })).status).toBe(401);
    await put(path, { value });
    const anonymous = { method: "DELETE", headers: { authorization: "" } };
    expect((await call(path, anonymous)).status).toBe(401);
    expect(store.listSecrets()).toHaveLength(1);
    expect((await put("/api/projects/org/a/secrets/other", { value })).status).toBe(404);
  });
});
