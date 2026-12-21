import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { BugsinkClient } from "./bugsink/client.js";
import { BugsinkDesk } from "./bugsink/intake.js";
import { runClaude, runnerOptionsFromConfig } from "./claude/runner.js";
import {
  buildConfig,
  ConfigError,
  readConfigLayers,
  redactConfig,
  type ConfigLayers,
} from "./config/load.js";
import { ConfigManager, validateOverrides, type Overrides } from "./config/overrides.js";
import { PROJECTS_KEY, TRIAGE_KEY } from "./config/projects.js";
import { bugsinkConfigured, type Config } from "./config/schema.js";
import { Engine } from "./engine/engine.js";
import { prLifecycle } from "./engine/pr-lifecycle.js";
import { ensureWritableDir } from "./fs.js";
import { GiteaClient } from "./gitea/client.js";
import { GiteaError } from "./gitea/http.js";
import { Discovery } from "./http/discovery.js";
import { startStatusServer } from "./http/server.js";
import {
  createLogger,
  LogBuffer,
  makeRedactor,
  SecretValues,
  type Logger,
  type SecretSource,
} from "./log.js";
import { prodTokenValues } from "./prod-api.js";
import { SecretStore } from "./secrets.js";
import { initSentry, type ErrorReporter } from "./sentry.js";
import { StateStore } from "./state/store.js";
import { GitError, Workspace } from "./workspace/git.js";

/**
 * Process entrypoint: load config (failing fast with a readable message),
 * layer the dashboard's saved overrides on top, wire the real Gitea client,
 * state store, workspaces and Claude runner into the engine, serve the
 * dashboard, and stop gracefully on SIGINT/SIGTERM so in-flight work is
 * resumed on the next start.
 */

export interface App {
  engine: Engine;
  store: StateStore;
  /** Bugsink alert intake; undefined unless BUGSINK_URL, _API_TOKEN and _WEBHOOK_SECRET are set. */
  bugsink: BugsinkDesk | undefined;
  /** Lists what the bot's tokens can see, for the Projects page. */
  discovery: Discovery;
  stop(): Promise<void>;
}

export function createApp(
  config: Config,
  log: Logger,
  store: StateStore = StateStore.open(config.paths.dataDir),
  secrets: SecretSource = [],
  secretStore?: SecretStore,
): App {
  const gitea = new GiteaClient({
    baseUrl: config.gitea.url,
    token: config.gitea.token,
    redact: makeRedactor(secrets),
  });
  // The API client only needs URL and token: follow-through reads issues even
  // when alert intake (which also needs the webhook secret) is off.
  const bugsinkClient =
    config.bugsink.url !== undefined && config.bugsink.token !== undefined
      ? new BugsinkClient({ baseUrl: config.bugsink.url, token: config.bugsink.token })
      : undefined;
  const bugsink =
    bugsinkConfigured(config.bugsink) && bugsinkClient !== undefined
      ? new BugsinkDesk({ config, gitea, bugsink: bugsinkClient, store, log })
      : undefined;
  const engine = new Engine({
    config,
    gitea,
    store,
    log,
    lifecycle: prLifecycle({
      config,
      gitea,
      log,
      ...(bugsinkClient === undefined ? {} : { bugsink: bugsinkClient }),
    }),
    workspace: (repo) =>
      new Workspace(
        {
          root: config.paths.workspaceDir,
          giteaUrl: config.gitea.url,
          token: config.gitea.token,
          userName: config.git.userName,
          userEmail: config.git.userEmail,
          labelPrefix: config.labelPrefix,
          testServices: config.toolchain.testServices,
          ...(config.toolchain.autoInstall
            ? { toolchain: { timeoutMs: config.toolchain.installTimeoutMin * 60_000 } }
            : {}),
        },
        repo.ref,
      ),
    // Options are read per run so dashboard changes (timeout, budget) apply to the next one.
    runClaude: (request) => runClaude(runnerOptionsFromConfig(config), request),
    secrets: secretStore,
    sweeps: bugsink === undefined ? [] : [() => bugsink.sweep()],
  });
  return {
    engine,
    store,
    bugsink,
    discovery: new Discovery({ gitea, bugsink: bugsinkClient }),
    async stop() {
      await engine.stop();
      store.close();
    },
  };
}

export async function main(env: NodeJS.ProcessEnv = process.env): Promise<App> {
  const layers = readConfigLayers({ env });
  const base = buildConfig(layers, {});
  const secrets = new SecretValues([
    base.gitea.token,
    base.secrets.encryptionKey,
    base.dashboard.token,
    base.sentry.dsn,
    base.bugsink.token,
    base.bugsink.webhookSecret,
    env.CLAUDE_CODE_OAUTH_TOKEN,
    env.ANTHROPIC_API_KEY,
    ...prodTokenValues(env),
  ]);
  const commit = env.GIT_SHA ?? "unknown";
  const reporter = await initSentry(base, { version: packageVersion(), commit, secrets, env });
  try {
    return await start(env, layers, base, { secrets, commit, reporter });
  } catch (error) {
    // A crash-looping container should show up in Sentry, not just its logs.
    reporter?.captureException(error);
    await reporter?.flush(FLUSH_TIMEOUT_MS);
    throw error;
  }
}

const FLUSH_TIMEOUT_MS = 2000;

async function start(
  env: NodeJS.ProcessEnv,
  layers: ConfigLayers,
  base: Config,
  run: {
    secrets: SecretValues;
    commit: string;
    reporter: ErrorReporter | undefined;
  },
): Promise<App> {
  const { reporter } = run;
  const logs = new LogBuffer();
  const log = createLogger(base.logLevel, {
    secrets: run.secrets,
    sink: (line) => {
      logs.push(line);
    },
    report: reporter?.report,
  });

  // Paths aren't editable from the dashboard, so the base config finds the store.
  // Check the workspace mount now rather than on the first clone.
  ensureWritableDir(base.paths.workspaceDir, "Workspace directory");
  const store = StateStore.open(base.paths.dataDir);
  const { config, overrides } = withSavedOverrides(layers, base, store.getConfigOverrides(), log);
  log.setLevel(config.logLevel);
  log.info("IssueDispatcher starting", {
    version: packageVersion(),
    commit: run.commit,
    sentry: reporter === undefined ? "disabled" : "enabled",
    config: redactConfig(config),
    dashboardOverrides: Object.keys(overrides),
  });

  const secretStore = new SecretStore({
    store,
    key: config.secrets.encryptionKey,
    values: run.secrets,
    log,
  });
  const app = createApp(config, log, store, run.secrets, secretStore);
  const configManager = new ConfigManager({
    layers,
    live: config,
    overrides,
    save: (next) => {
      store.setConfigOverrides(next);
    },
    onChange: (changed) => {
      if (changed.includes("logLevel")) log.setLevel(config.logLevel);
      app.engine.configChanged(changed);
    },
  });
  // Up before the first poll, so a container healthcheck sees startup progress.
  const server =
    config.status.port === 0
      ? undefined
      : await startStatusServer({
          config,
          store: app.store,
          snapshot: () => app.engine.snapshot(),
          version: packageVersion(),
          commit: run.commit,
          configManager,
          control: app.engine,
          discovery: app.discovery,
          secrets: secretStore,
          redact: makeRedactor(run.secrets),
          logs,
          log,
          bugsink: app.bugsink,
        });
  if (server) {
    log.info("status server and dashboard listening", {
      host: config.status.host,
      port: server.port,
      dashboardLocked: config.dashboard.token === undefined,
    });
    if (config.dashboard.token === undefined) {
      log.warn("dashboard is locked: set DASHBOARD_TOKEN to log in");
    }
  }

  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info("shutting down; in-flight work resumes on next start", { signal });
    Promise.all([app.stop(), server?.close()])
      .then(() => reporter?.flush(FLUSH_TIMEOUT_MS))
      .then(
        () => process.exit(0),
        (error: unknown) => {
          log.error("shutdown failed", { error });
          process.exit(1);
        },
      );
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  try {
    await app.engine.start();
  } catch (error) {
    // Don't let the open status server keep a failed process alive.
    await Promise.all([app.stop(), server?.close()]);
    throw error;
  }
  if (app.bugsink !== undefined) {
    log.info("bugsink intake ready", {
      enabled: config.bugsink.enabled,
      projects: config.bugsink.projects,
    });
  }
  if (config.repos.length + config.orgs.length + config.watchedRepos.length === 0) {
    log.warn("no repos to watch: switch some on from the Projects page, or set REPOS or ORGS");
  }
  log.info("watching repos", { repos: app.engine.watchedRepos().map((repo) => repo.fullName) });
  return app;
}

/**
 * Apply the overrides saved from the dashboard. If they no longer validate
 * (env changed underneath them, or a newer build tightened a limit), start
 * without them rather than refusing to start: the dashboard can fix them.
 */
export function withSavedOverrides(
  layers: ConfigLayers,
  base: Config,
  saved: Overrides,
  log: Logger,
): { config: Config; overrides: Overrides } {
  if (Object.keys(saved).length === 0) return { config: base, overrides: {} };
  const attempt = (input: Overrides) => {
    const overrides = validateOverrides(input);
    return { config: buildConfig(layers, overrides), overrides };
  };
  try {
    return attempt(saved);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    // One project's settings can depend on the config file (notes for an API whose URL
    // is there). Losing them mustn't also unwatch every repo.
    const { [PROJECTS_KEY]: projects, [TRIAGE_KEY]: triage, ...rest } = saved;
    if (projects !== undefined || triage !== undefined) {
      try {
        const kept = attempt(rest);
        log.warn("ignoring saved project settings; they are no longer valid", { error });
        return kept;
      } catch (inner) {
        if (!(inner instanceof ConfigError)) throw inner;
      }
    }
    log.warn("ignoring saved dashboard config; it is no longer valid", { error });
    return { config: base, overrides: {} };
  }
}

/** The version from package.json (next to dist/ at runtime), or "unknown". */
function packageVersion(): string {
  try {
    const manifest = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version?: unknown };
    return typeof manifest.version === "string" ? manifest.version : "unknown";
  } catch {
    return "unknown";
  }
}

// Run only when executed directly (`node dist/main.js`), not when imported by tests.
const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main().catch((error: unknown) => {
    // Expected startup problems (bad config, wrong bot user, unreachable Gitea)
    // get a one-line message; anything else keeps its stack trace.
    const portInUse = (error as NodeJS.ErrnoException | undefined)?.code === "EADDRINUSE";
    const expected =
      error instanceof ConfigError ||
      error instanceof GiteaError ||
      error instanceof GitError ||
      portInUse;
    console.error(
      expected
        ? `startup failed: ${portInUse ? "STATUS_PORT is already in use. " : ""}${(error as Error).message}`
        : error,
    );
    process.exitCode = 1;
  });
}
