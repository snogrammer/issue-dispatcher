# Dashboard

IssueDispatcher serves a web dashboard from the same server as `/healthz` and
`/status` (`STATUS_PORT`, default `8080`). Open `http://<host>:8080/`.

It binds to `STATUS_HOST`, `127.0.0.1` by default, so it's only reachable
from inside the container. The Coolify and Portainer compose files set
`STATUS_HOST=0.0.0.0` for their proxies (see [deploy.md](deploy.md#status)); for the
local compose stack, set it in `.env` and publish the port yourself. If it's reachable beyond localhost, put it
behind a reverse proxy with HTTPS. The session cookie gets `Secure` when the
proxy sends `X-Forwarded-Proto: https`.

## Pages

| Page             | What it shows                                                                                                                                                                                                                                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overview**     | The live deck: health and last poll, pause banners, sessions, held and waiting counts, 24h and 7d spend, Bugsink alerts per triage class (once there are any), and the pipeline board (Up next → Working → In review → Blocked). Below it, recent activity and every project at a glance. **List** shows the same as tables                     |
| **Projects**     | A card per watched repo: what it holds now, what's waiting, spend, success rate, issues done and the run-outcome split over 7, 30 or 90 days. Repos it isn't watching are listed with why. Below them, every repo and Bugsink project the bot can see ([setup](#projects)). Click one for its own board, daily spend, models, activity and runs |
| **Activity**     | What happened, newest first and grouped by day: runs starting and finishing (with cost and error), and issues finished or dropped. Filter by project or kind                                                                                                                                                                                    |
| **Runs & costs** | Daily spend chart, spend by project and by model for 7/30/90 days, and the full run history filtered by project, phase, outcome or model                                                                                                                                                                                                        |
| **Config**       | Every runtime setting with its current value and where it comes from (default, file, env, dashboard), editable. Read-only settings are listed below                                                                                                                                                                                             |
| **Logs**         | The last 1,000 log lines, then live as they're written. Filter by level or text, pause, clear                                                                                                                                                                                                                                                   |

Click an issue anywhere for its record (state, branch, open PR, fix rounds) and a timeline of its runs with model, effort, outcome, cost, tokens and errors.

Overview, Projects and the issue page refresh every 5 seconds. On the board, a card that changes state glides to its new lane, a card with a Claude run in progress carries a moving border and a running timer, and an issue that finishes shows **Done** before it leaves. With reduced motion turned on in the OS, everything updates in place without animation.

### Keyboard

| Keys                                 | Does                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `⌘K` / `Ctrl K`, `/`, `?`            | Open the command palette: jump to a page, project, held issue, queued ticket or run, or poll now, pause or resume pickups |
| `g` then `o` `p` `a` `r` `c` `l` `w` | Go to Overview, Projects, Activity, Runs, Config, Logs, Work list                                                         |

## Logging in

Everything on the dashboard needs a login. A visitor without a session gets a
landing page with the logo, a token field and, if `DASHBOARD_HOME_URL` is set,
a link back to it (your blog, GitHub profile, …). Nothing else answers: other
pages redirect to the landing page, `/status` and the API answer `401`. Only
`/healthz` stays open, for the container healthcheck.

- `DASHBOARD_TOKEN` unset (the default): the dashboard is locked. The landing
  page says login is disabled.
- Set (16+ characters, e.g. `openssl rand -hex 24`): enter the token on the
  landing page. The browser gets an HttpOnly, `SameSite=Strict` cookie derived
  from the token (not the token itself), valid for 30 days, and lands on the
  page it asked for (`/#/runs` stays `/#/runs`). Rotating the token logs
  everyone out; an open dashboard goes back to the landing page on its next
  request.

Scripts can send `Authorization: Bearer <token>` instead, for reads and
writes alike:

```sh
curl -H "Authorization: Bearer $DASHBOARD_TOKEN" http://127.0.0.1:8080/status
curl -X POST -H "Authorization: Bearer $DASHBOARD_TOKEN" http://127.0.0.1:8080/api/actions/poll-now
```

Writes made with the cookie must come from the dashboard's own origin. Ten
failed logins in a minute lock logins for the rest of that minute. Every change
is logged with `"dashboard": true`.

## Analytics

Off by default. Set `PLAUSIBLE_SCRIPT_URL` to a [Plausible](https://plausible.io/)
tracking script, from plausible.io or a self-hosted Community Edition, and
every dashboard page, the landing page included, loads it:

- the per-site script from the site's installation settings, e.g.
  `https://plausible.example.com/js/pa-XXXXXXXX.js`; or
- the classic `https://plausible.example.com/js/script.js`, with
  `PLAUSIBLE_DOMAIN` set to the site's domain in Plausible.

The page's Content-Security-Policy then allows that script's origin for
scripts and requests, and nothing else. Plausible's snippet normally includes
an inline script, which the CSP forbids, so the dashboard sets up the same
`window.plausible` queue from its own code instead. Paste only the script URL,
not the snippet. The dashboard's pages are hash routes (`/#/runs`); to count
them apart, turn on hash-based routing in the site's script settings (or use
the classic `script.hash.js`).

## Actions

On the overview:

- **Pause pickups / Resume pickups**: a kill switch. While paused, no new
  issue is started. Work already in progress (runs, CI fixes, review rounds,
  merges) carries on. The pause is saved and survives restarts.
- **Poll now**: start a reconcile pass without waiting for `POLL_INTERVAL_S`.
- **Clear pause** (shown on the usage-limit and "Claude Code can't
  authenticate" banners): lift a usage-limit, near-limit or auth pause early
  and reset the backoff, e.g. after topping up credits or fixing credentials.
  If the problem is still there, the next run hits it and pauses again.

## Projects

Under the project cards, the Projects page sets up what the dispatcher works
on. Changes apply on the next poll and survive restarts.

**All repositories** lists every repo the bot's token can see. Switch **Watch**
on to have the dispatcher work on it. These add to `REPOS` and `ORGS`:

- A repo selected by env or the config file says so, and its switch is
  read-only. One selected by an org or `owner/*` saved on the Config page is
  changed there.
- Archived and empty repos, ones with issues turned off and ones the bot can't
  write to show the reason and can't be switched on.
- Switching a repo off never stops a run in progress, but the dispatcher stops
  following its open issue and PR until it's switched on again.

**Bugsink projects** lists every project the Bugsink token can see, with the
repo its alerts are filed in. Only watched repos are offered. A project mapped
in `BUGSINK_PROJECTS` is read-only here. It needs `BUGSINK_URL` and
`BUGSINK_API_TOKEN`; receiving alerts also needs the webhook
([bugsink.md](bugsink.md)).

Both lists are kept for five minutes. **Refresh** looks again now.

### Project settings

Click a project, then **Settings**, to set it up without writing JSON:

- **Bugsink**: ignore and config patterns and the burst window, for each
  Bugsink project mapped to the repo ([triage](bugsink.md#triage)).
- **Deploy follow-through**: workflow, health and version URLs, timeouts
  ([details](config.md#post-merge-follow-through)).
- **Production API**: base URL, notes and the token, which is stored
  [encrypted](config.md#secrets-entered-in-the-dashboard) and never shown again
  ([details](config.md#read-only-production-access)).
- **Routing**: model, effort and turn limit for the repo's runs.
- **Checks**: the repo's [check contract](checks.md), to read. Change it in the
  repo.

Each field shows its value and where it comes from. Only the fields you change
are stored, and they win over the config file and over JSON saved on the Config
page (file < Config page < project settings). An emptied field is unset for the
repo; **Reset** hands it back to the config file. **Turn off** ignores the
file's whole section for the repo, and **Use config file** undoes that.

If a project's settings stop being valid, for example because the file entry
they added to was deleted, the dispatcher logs a warning and starts without the
project settings. Watched repos and other dashboard config still apply.

## Config

The Config page edits these settings, which apply to the running dispatcher
**without a restart**:

| Key                                                                                | Takes effect                                              |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `pollIntervalS`                                                                    | immediately (a poll starts, then the new interval)        |
| `maxConcurrentSessions`, `ciMaxQueue`                                              | next poll. Lowering the cap never stops a run in progress |
| `maxFixAttempts`, `requireCi`, `mergeStyle`, `ciNoStatusTimeoutMin`                | next poll                                                 |
| `rateLimit.backoffBaseMin`, `rateLimit.backoffMaxMin`, `rateLimit.pickupThreshold` | next run that reports usage                               |
| `claude.timeoutMin`, `claude.maxBudgetUsd`                                         | runs started afterwards                                   |
| `routing` (default, phases, repos, modelLabels) as JSON                            | runs started afterwards; new `model:` labels are created  |
| `repos`, `orgs`                                                                    | immediately (repos are rediscovered)                      |
| `logLevel`                                                                         | immediately                                               |

Values saved here are stored in the state database (`DATA_DIR`) and **override
env and the config file** (file < env < dashboard). Each one replaces the
whole value at its key: a saved `routing` replaces the file's routing table and
`CLAUDE_MODEL`. **Reset** removes an override so the key falls back to env, the
file or its default. A save is validated with the same rules as startup, and
nothing is saved or applied unless the whole config is valid.

These stay env/file-only and need a restart to change: the Gitea URL, bot,
token and human reviewer, the label prefix, paths, the status server, the
Claude binary and permission mode, the commit identity, and all secrets. They
change who the bot is, where its data lives, or how much it may do unattended,
which a dashboard session shouldn't be able to change.

If saved overrides stop being valid (for example, env changed underneath them),
the dispatcher logs a warning and starts without them. Saving from the
dashboard again replaces them.

## API

The dashboard uses a small JSON API, which is also usable from scripts with a
bearer token. Only the session, login and logout endpoints answer without one:

| Endpoint                                                                                                          | Notes                                                                                        |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `GET /api/session`                                                                                                | Public. Logged out: whether login is enabled, home URL. Logged in: Gitea URL, bot, version   |
| `POST /api/login` `{"token": …}`, `POST /api/logout`                                                              | Public. Session cookie                                                                       |
| `GET /api/runs?repo&phase&exit&model&limit&before`                                                                | Run history, newest first; `exit=running` for unfinished runs. Page with `before=<next>`     |
| `GET /api/costs?days=30&repo`                                                                                     | Totals per day, repo and model; `repo` narrows to one project                                |
| `GET /api/projects?days=7`                                                                                        | Per repo: runs by outcome, spend, tokens, last run, issues done and dropped                  |
| `GET /api/activity?limit&repo&before`                                                                             | Runs started and finished, issues done and dropped, newest first. Page with `before=<next>`  |
| `GET /api/work/<owner>/<repo>/<issue>`                                                                            | One issue's work record and runs                                                             |
| `GET /api/config`, `PATCH /api/config` `{"set": {…}, "reset": ["key"]}`                                           | Config view; change or drop single overrides                                                 |
| `PUT /api/config` `{"overrides": {…}}`                                                                            | Replace the override document. Projects page settings it doesn't mention are kept            |
| `GET /api/discovery/repos?refresh`, `GET /api/discovery/bugsink?refresh`                                          | Repos and Bugsink projects the bot's tokens can see; `refresh=1` skips the five-minute cache |
| `PUT /api/projects/<owner>/<repo>/watch` `{"watched": true}`                                                      | Watch a repo or stop                                                                         |
| `GET /api/projects/<owner>/<repo>/settings`                                                                       | One project's settings, with values and sources                                              |
| `PUT /api/projects/<owner>/<repo>/settings` `{"set": {"deploy": {"timeoutMin": 45}}, "reset": ["routing.model"]}` | Change or reset single fields; `null` unsets a field or turns a section off                  |
| `GET /api/projects/<owner>/<repo>/checks`                                                                         | The repo's check contract                                                                    |
| `PUT /api/projects/<owner>/<repo>/secrets/prodApiToken` `{"value": …}`, `DELETE` on the same path                 | Set or clear the production API token. No endpoint returns it                                |
| `PUT /api/bugsink/projects/<id>` `{"repo": "owner/repo"}`                                                         | Send a Bugsink project's alerts to a repo; `null` unmaps it                                  |
| `POST /api/actions/{pause-pickups,resume-pickups,clear-usage-pause,poll-now}`                                     | Control actions                                                                              |
| `GET /api/logs?limit`, `GET /api/logs/stream`                                                                     | Recent lines; live lines as server-sent events                                               |
