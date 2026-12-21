# Configuration

The dispatcher reads environment variables and, optionally, a YAML file named by
`CONFIG_FILE`. Env values override the file, and values saved from the
[dashboard](dashboard.md#config) override both (file < env < dashboard).
Everything is validated at startup; an invalid value stops the process with a
message naming the key and the variable it came from.

Secrets (`GITEA_TOKEN`, `DASHBOARD_TOKEN`, `CONFIG_ENCRYPTION_KEY`, `SENTRY_DSN`, `BUGSINK_API_TOKEN`, `BUGSINK_WEBHOOK_SECRET`) are accepted **only** from env. Putting them in
the YAML file is an error. Empty variables count as unset.

## Environment variables

| Variable                        | Config key                     | Default                            | Notes                                                                                                                                                                                  |
| ------------------------------- | ------------------------------ | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GITEA_URL`                     | `gitea.url`                    | required                           | `http(s)://` base URL of the Gitea instance; trailing slash removed                                                                                                                    |
| `GITEA_PUBLIC_URL`              | `gitea.publicUrl`              | `GITEA_URL`                        | Where people reach Gitea, used for links in the dashboard and in comments. Set it when `GITEA_URL` is an internal address (e.g. `http://gitea:3000`)                                   |
| `GITEA_TOKEN`                   | `gitea.token`                  | required                           | Token owned by the bot account. Secret: env only                                                                                                                                       |
| `BOT_USERNAME`                  | `gitea.botUsername`            | required                           | Issues assigned to this user are picked up                                                                                                                                             |
| `HUMAN_REVIEWER`                | `humanReviewer`                | required                           | Assignee for follow-up and question issues                                                                                                                                             |
| `REPOS`                         | `repos`                        | `[]`                               | Comma-separated `owner/repo` list; `owner/*` takes every repo of an org or user                                                                                                        |
| `ORGS`                          | `orgs`                         | `[]`                               | Orgs whose repos are discovered; token needs `read:organization`. Both can stay empty: switch repos on from the [Projects page](dashboard.md#projects)                                 |
| `CONFIG_FILE`                   | —                              | unset                              | Path to an optional YAML config file                                                                                                                                                   |
| `LABEL_PREFIX`                  | `labelPrefix`                  | `claude`                           | Prefix for state labels (`claude:working`, …)                                                                                                                                          |
| `POLL_INTERVAL_S`               | `pollIntervalS`                | `60`                               | Seconds between reconcile passes (min 10)                                                                                                                                              |
| `MAX_CONCURRENT_SESSIONS`       | `maxConcurrentSessions`        | `1`                                | Claude sessions running at once, across all repos                                                                                                                                      |
| `MAX_FIX_ATTEMPTS`              | `maxFixAttempts`               | `2`                                | CI/review/rebase fix rounds per PR before filing a ticket for the human (see [workflow](workflow.md))                                                                                  |
| `DIGEST_HOUR_UTC`               | `digestHourUtc`                | `14`                               | UTC hour after which the day's non-blocking questions are posted as one digest issue per repo (see [workflow](workflow.md#questions))                                                  |
| `REQUIRE_CI`                    | `requireCi`                    | `true`                             | Never auto-merge a PR that reports no CI status. Accepts `true/false/1/0/yes/no/on/off`                                                                                                |
| `MERGE_STYLE`                   | `mergeStyle`                   | repo default                       | `merge`, `rebase`, `rebase-merge`, `squash` or `fast-forward-only`; unset uses each repo's default merge style                                                                         |
| `CI_MAX_QUEUE`                  | `ciMaxQueue`                   | `2`                                | Don't start Claude runs while this many Actions runs are queued or running across the watched repos                                                                                    |
| `CI_NO_STATUS_TIMEOUT_MIN`      | `ciNoStatusTimeoutMin`         | `15`                               | Minutes without any CI status before filing a question issue                                                                                                                           |
| `RATE_LIMIT_BACKOFF_BASE_MIN`   | `rateLimit.backoffBaseMin`     | `15`                               | Pause after a usage limit with no reset time: this many minutes, doubling each time                                                                                                    |
| `RATE_LIMIT_BACKOFF_MAX_MIN`    | `rateLimit.backoffMaxMin`      | `300`                              | Cap for that backoff (must be ≥ the base)                                                                                                                                              |
| `RATE_LIMIT_PICKUP_THRESHOLD`   | `rateLimit.pickupThreshold`    | `0.9`                              | Stop picking up new issues once a usage window is this full (0–1]; work in progress continues                                                                                          |
| `CLAUDE_BIN`                    | `claude.bin`                   | `claude`                           | Claude Code executable                                                                                                                                                                 |
| `CLAUDE_TIMEOUT_MIN`            | `claude.timeoutMin`            | `60`                               | Wall-clock limit per Claude run                                                                                                                                                        |
| `CLAUDE_PERMISSION_MODE`        | `claude.permissionMode`        | `bypassPermissions`                | `bypassPermissions`, `acceptEdits`, `auto` or `dontAsk`. The default relies on the container being the sandbox (see below)                                                             |
| `CLAUDE_MAX_BUDGET_USD`         | `claude.maxBudgetUsd`          | unset                              | Per-run spending cap passed to `--max-budget-usd` (API-key billing)                                                                                                                    |
| `TOOLCHAIN_AUTO_INSTALL`        | `toolchain.autoInstall`        | `true`                             | Install the language versions a repo pins (`.tool-versions`, `.python-version`, …) with asdf before each run                                                                           |
| `TOOLCHAIN_INSTALL_TIMEOUT_MIN` | `toolchain.installTimeoutMin`  | `20`                               | Limit per version install (Python and Ruby compile from source the first time)                                                                                                         |
| `TEST_SERVICES`                 | `toolchain.testServices`       | none (compose: Postgres and Redis) | Comma-separated URLs of services running next to the dispatcher for repos' tests (`postgres://…`, `redis://…`); Claude is told to point the tests at them                              |
| `GIT_USER_NAME`                 | `git.userName`                 | `BOT_USERNAME`                     | Commit author name in workspaces                                                                                                                                                       |
| `GIT_USER_EMAIL`                | `git.userEmail`                | `<bot>@noreply.<gitea host>`       | Commit author email in workspaces                                                                                                                                                      |
| `CLAUDE_MODEL`                  | `routing.default.model`        | CLI default                        | Global default model (alias or full ID)                                                                                                                                                |
| `CLAUDE_EFFORT`                 | `routing.default.effort`       | CLI default                        | One of `low`, `medium`, `high`, `xhigh`, `max`                                                                                                                                         |
| `CLAUDE_MAX_TURNS`              | `routing.default.maxTurns`     | `100`                              | Global default turn limit per run                                                                                                                                                      |
| `MODEL_LABELS`                  | `routing.modelLabels`          | `opus,sonnet,haiku`                | Models offered as `model:<name>` issue labels, plus any model named in routing rules                                                                                                   |
| `WORKSPACE_DIR`                 | `paths.workspaceDir`           | `./workspaces`                     | Repo checkouts; resolved to an absolute path                                                                                                                                           |
| `DATA_DIR`                      | `paths.dataDir`                | `./data`                           | SQLite state; resolved to an absolute path                                                                                                                                             |
| `LOG_LEVEL`                     | `logLevel`                     | `info`                             | `trace`, `debug`, `info`, `warn`, `error`, `fatal`                                                                                                                                     |
| `STATUS_PORT`                   | `status.port`                  | `8080`                             | Port for `/healthz` and `/status`; `0` turns the server off                                                                                                                            |
| `STATUS_HOST`                   | `status.host`                  | `127.0.0.1`                        | Address to bind; use `0.0.0.0` to reach `/status` from outside the container                                                                                                           |
| `DASHBOARD_TOKEN`               | `dashboard.token`              | unset                              | Logs in to the [dashboard](dashboard.md) and `/status` (16+ characters). Unset: locked. Secret: env only                                                                               |
| `CONFIG_ENCRYPTION_KEY`         | `secrets.encryptionKey`        | unset                              | Encrypts [secrets entered in the dashboard](#secrets-entered-in-the-dashboard): 32 bytes in base64 (`openssl rand -base64 32`). Unset: they can't be stored. Secret: env only          |
| `DASHBOARD_HOME_URL`            | `dashboard.homeUrl`            | unset                              | http(s) link shown on the dashboard's landing page and sidebar (a blog, GitHub profile, …)                                                                                             |
| `PLAUSIBLE_SCRIPT_URL`          | `dashboard.plausibleScriptUrl` | unset                              | https URL of a Plausible tracking script; set, dashboard pages load it ([analytics](dashboard.md#analytics))                                                                           |
| `PLAUSIBLE_DOMAIN`              | `dashboard.plausibleDomain`    | unset                              | `data-domain` for Plausible's classic `script.js`; per-site `pa-*.js` scripts don't need it                                                                                            |
| `SENTRY_DSN`                    | `sentry.dsn`                   | unset                              | Turns on [error reporting](operations.md#error-reporting) to Sentry or a Sentry-compatible server (e.g. Bugsink). Secret: env only                                                     |
| `SENTRY_ENVIRONMENT`            | `sentry.environment`           | `NODE_ENV`, else `production`      | Sentry environment, e.g. `prod`, `staging`                                                                                                                                             |
| `SENTRY_SERVICE_NAME`           | `sentry.serviceName`           | `claude-dispatcher`                | `service` tag and release prefix (`<name>@<version>`), to tell services apart in a shared org                                                                                          |
| `SENTRY_INSTANCE`               | `sentry.instance`              | hostname                           | Sentry server name; tells hosts or replicas apart (in Docker the hostname is the container ID)                                                                                         |
| `BUGSINK_URL`                   | `bugsink.url`                  | unset                              | Bugsink instance for [alert intake](bugsink.md), e.g. `https://bugsink.example.com`                                                                                                    |
| `BUGSINK_API_TOKEN`             | `bugsink.token`                | unset                              | Bugsink API token (resolve, mute, comment, read events). Secret: env only                                                                                                              |
| `BUGSINK_WEBHOOK_SECRET`        | `bugsink.webhookSecret`        | unset                              | Last segment of the alert URL `/hooks/bugsink/<secret>`; at least 32 characters. Secret: env only                                                                                      |
| `BUGSINK_PROJECTS`              | `bugsink.projects`             | `{}`                               | Comma-separated `<bugsink project id>=owner/repo` pairs, on top of the ones mapped on the [Projects page](dashboard.md#projects); these win. Alerts from unmapped projects are ignored |
| `BUGSINK_ENABLED`               | `bugsink.enabled`              | `true`                             | Global switch for intake; off, alerts are ignored. Editable from the dashboard                                                                                                         |
| `BUGSINK_MAX_REGRESSIONS`       | `bugsink.maxRegressions`       | `1`                                | Regressions after a fix that reopen the issue before it is frozen. Editable from the dashboard                                                                                         |

Claude Code authentication (`CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`) is
not part of the dispatcher's config; it is inherited by the `claude` process.
Dispatcher secrets (`GITEA_TOKEN`) are removed from that process's environment,
and the workspace holds no Git credentials while Claude runs: the dispatcher
fetches before and pushes after each run.
If Claude Code can't use its credentials, runs pause rather than fail; see
[operations](operations.md#claude-code-cant-authenticate).

`CLAUDE_PERMISSION_MODE=bypassPermissions` lets Claude run commands (tests,
builds, git) without approval. That is only reasonable because the dispatcher
is meant to run in an isolated container with no Docker socket and no
credentials beyond Claude's own. Use `acceptEdits` or `dontAsk` with an
allow-list in the repo's `.claude/settings.json` if that doesn't hold.

The plugins Claude's runs load are chosen when the image is built
(`CLAUDE_PLUGINS`), not in this config. See [plugins.md](plugins.md).

## YAML file

Any config key can be set in the file using the keys above (camelCase, nested).
Unknown keys are rejected so typos fail at startup. Routing rules can only be
expressed in the file:

```yaml
pollIntervalS: 120
routing:
  default: # global fallback (CLAUDE_MODEL / CLAUDE_EFFORT / CLAUDE_MAX_TURNS override these)
    model: sonnet
    maxTurns: 100
  phases: # per phase of work: implement, fix-ci, address-review, rebase
    implement: { model: opus, effort: high }
    rebase: { model: haiku, effort: low }
  repos: # per repository
    example-org/critical-service: { model: opus, effort: max }
  modelLabels: [opus, sonnet, haiku] # offered as model:<name> labels (MODEL_LABELS)
```

Each route entry accepts `model`, `effort` and `maxTurns`, all optional.

### Post-merge follow-through

Per repo, where its merges land. With an entry, an issue isn't done when its
PR merges: the dispatcher waits for the deploy, checks health and version, and
watches Bugsink first (see [workflow.md](workflow.md)). Set it in the file or as
on the project's [Settings tab](dashboard.md#project-settings):

```yaml
deploy:
  repos:
    example-org/web-app:
      workflow: publish.yml # the deploy workflow; its run for the merge commit must succeed
      healthUrls: [https://app.example.com/healthz] # each must answer 2xx
      versionUrl: https://app.example.com/healthz # JSON reporting the deployed commit
      versionField: commit # default
      timeoutMin: 30 # default; counted from the merge
      errorWatchMin: 10 # default; Bugsink watch, counted from the merge
```

Every field is optional; a step without its setting is skipped. The Bugsink
watch uses the projects mapped to the repo (`BUGSINK_PROJECTS` or the Projects page) and needs
`BUGSINK_URL` and `BUGSINK_API_TOKEN`.

### Read-only production access

Per repo, a production API Claude may read to check production state (is a
setting configured, does a record exist) instead of guessing. Set it in the
file or on the project's [Settings tab](dashboard.md#project-settings):

```yaml
prodApi:
  repos:
    example-org/web-app:
      baseUrl: https://app.example.com/api
      tokenEnv: PROD_API_TOKEN_WEB_APP # optional: the variable holding the key, never the key itself
      notes: GET /admin/settings lists which integrations are configured. # optional, for Claude
```

**The key must have no write scope.** Create a dedicated read-only key for the
dispatcher; it's the only thing keeping a run from changing production.

How the key is kept contained:

- It's entered on the project's Settings tab and stored encrypted (below), or
  lives in an environment variable, which must be named
  `PROD_API_TOKEN_<NAME>`. The stored one wins. Every such value is redacted from the
  logs, the dashboard and everything the dispatcher sends to Gitea (comments,
  issues, PRs), from startup on.
- `PROD_API_TOKEN_*` variables are stripped from every child process. A run gets
  only its own repo's key, as `PROD_API_TOKEN` (with `PROD_API_URL`), and check
  contracts get none.
- It is never written into the workspace, the prompt or a PR body. The prompt
  names the base URL and the variables, and tells Claude never to write the key
  anywhere.

Claude reports what it checked (or assumed) in the report's `productionCheck`,
which the PR description shows. A repo without an entry gets a prompt saying
production isn't visible, so its runs record their assumptions instead.

### Secrets entered in the dashboard

Set `CONFIG_ENCRYPTION_KEY` to store a project's production API token from its
[Settings tab](dashboard.md#project-settings), with no redeploy per project:

```sh
openssl rand -base64 32
```

Tokens are encrypted with AES-256-GCM in the state database. The dashboard can
set, replace and clear one, and shows whether it's set, but never the value.
A token is tied to its repo and to the host of its base URL: point the base URL
at another host and the token isn't sent until you enter it again.

**Back the key up.** Stored tokens can't be read without it. With a missing,
malformed or different key the dispatcher still runs, stored tokens are
unavailable, the Settings tab says why, and tokens from env keep working. If the
old key is gone, clear every stored token (this works without the key), then
enter them again under the new one.

The encryption protects copies of the database, such as backups. It doesn't
protect against someone who controls the running container: Claude's runs share
its user account, and the key is in the dispatcher's environment, as
`GITEA_TOKEN` is.

### How a run's model, effort and turn limit are chosen

Each layer overrides the ones before it, field by field:

1. `routing.default` (and `CLAUDE_MODEL` / `CLAUDE_EFFORT` / `CLAUDE_MAX_TURNS`)
2. `routing.phases.<phase>`: `implement`, `fix-ci`, `address-review` or `rebase`
3. `routing.repos.<owner/repo>`
4. Issue labels: `model:<name>` and `effort:<level>`

With the example above:

| Run                                      | Model    | Effort      | Why                                                        |
| ---------------------------------------- | -------- | ----------- | ---------------------------------------------------------- |
| CI fix in another repo                   | `sonnet` | CLI default | global default; no phase rule for `fix-ci`                 |
| Rebase in another repo                   | `haiku`  | `low`       | phase rule                                                 |
| CI fix in `example-org/critical-service` | `opus`   | `max`       | repo rule                                                  |
| Same, issue labeled `model:haiku`        | `haiku`  | `max`       | label overrides the model; effort still from the repo rule |

A `model:` label only applies if the model is configured (in `MODEL_LABELS`
or named somewhere in `routing`), and an `effort:` label only with a level the
CLI accepts. Unknown values, or two different labels of the same kind, are
ignored and logged as a warning, so the run falls back to the layers below.
Anything left unset uses the Claude Code CLI's own default. The chosen model,
effort and turn limit are recorded with each run.

The labels these settings produce are listed in [labels.md](labels.md).
