# Bugsink auto-fix

The dispatcher can take error alerts from [Bugsink](https://www.bugsink.com/)
and turn each new Bugsink issue into a Gitea issue assigned to the bot. From
there it is ordinary work: the bot picks it up, opens a PR, and merges once CI
passes. When the fix is done (merged, or for a repo with a deploy target,
deployed and verified), the dispatcher marks the Bugsink issue resolved.
If the error comes back, the issue is reopened once for another attempt. If it
comes back a second time, auto-fix for that issue is frozen and handed to
`HUMAN_REVIEWER`.

## Setup

1. Create a Bugsink API token with `issues:read`, `issues:triage` and
   `issues:comment`, and generate a webhook secret:

   ```sh
   openssl rand -hex 32
   ```

2. Set these on the dispatcher (see [configuration](config.md)) and redeploy:

   ```sh
   BUGSINK_URL=https://bugsink.example.com
   BUGSINK_API_TOKEN=...
   BUGSINK_WEBHOOK_SECRET=<the hex string>
   # Optional: <bugsink project id>=owner/repo, comma-separated
   BUGSINK_PROJECTS=5=VibeCo/claude-dispatcher,4=VibeCo/moonext
   ```

   Then pick each project's repo on the dashboard's
   [Projects page](dashboard.md#projects). `BUGSINK_PROJECTS` does the same from
   env and wins for a project in both. The project ID is the number in the project's URL
   (`/projects/<id>/…`), or `id` in `GET /api/canonical/0/projects/`. The
   repos in it don't have to be watched, but the bot only works issues in
   repos it watches.

3. For each project, add an alert in Bugsink: **Project → Alerts → Add
   service → Custom webhook**, with the URL

   ```text
   https://<dispatcher host>/hooks/bugsink/<BUGSINK_WEBHOOK_SECRET>
   ```

   Bugsink must reach that URL over the public internet: by default it refuses
   webhook targets on private addresses. Use **Send test message**; the
   dispatcher logs `bugsink test alert`. Keep the project's "alert on new
   issue" and "alert on regression" switches on.

Bugsink can't sign its webhooks or add headers, so the secret path segment is
the only authentication. Treat the URL as a secret. A wrong secret answers 404,
just like a path that doesn't exist.

## What happens

| Bugsink says                                                           | Dispatcher does                                                                                                                                                                       |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New issue (after [triage](#triage))                                    | Files `Bugsink: <title>` in the mapped repo with the error, the latest stacktrace and a link, labeled `bugsink` and assigned to the bot. Comments the Gitea link on the Bugsink issue |
| New issue, configuration or secret error                               | Files `Bugsink (config): <title>` labeled `bugsink` and `bugsink:config`, assigned to `HUMAN_REVIEWER`, not the bot                                                                   |
| New issue, same root cause as one filed within the burst window        | Comments on that Gitea issue instead of opening another; both resolve together                                                                                                        |
| New issue matching an ignore pattern                                   | Nothing (logged at debug and counted)                                                                                                                                                 |
| New issue whose stack frames all point at deleted code                 | Files it **closed** as `Bugsink (stale): <title>`, labeled `bugsink:stale`, listing the missing files, and resolves it in Bugsink. No Claude run                                      |
| (the bot's fix is done: merged, or deployed and verified)              | Resolves the Bugsink issue, retrying each poll until Bugsink answers                                                                                                                  |
| Regressed, up to `BUGSINK_MAX_REGRESSIONS` times (default 1)           | Reopens the Gitea issue, assigns the bot again and comments the new stacktrace                                                                                                        |
| Regressed again                                                        | **Freezes**: labels the issue `bugsink:frozen`, unassigns the bot, mutes the Bugsink issue and asks `HUMAN_REVIEWER`                                                                  |
| Anything else (an alert while a fix is in progress, an unmute, a test) | Nothing                                                                                                                                                                               |

Only a fix the bot shipped resolves the Bugsink issue. For a repo with a
deploy target (`deploy.repos`, [config.md](config.md#post-merge-follow-through))
that means deployed and verified, so the issue isn't marked resolved before the
fix runs in production. If someone closes the
Gitea issue by hand, Bugsink is left alone.

To **unfreeze** an issue, remove `bugsink:frozen` and assign the bot again.
When that fix merges, the issue is resolved in Bugsink and the regression count
starts over. Unmute it in Bugsink as well, so that a later regression alerts
again.

To pause intake everywhere, set `BUGSINK_ENABLED=false` or switch it off on the
dashboard's Config page. Alerts are then acknowledged and ignored, and nothing
is filed for them later. Fixes already in progress still resolve their Bugsink
issues when they merge.

Links between Bugsink and Gitea issues live in the state database
(`bugsink_link`). Each filed issue's body also ends with a hidden
`<!-- bugsink:<uuid> -->` marker.

## Triage

Not every error is a bug the bot can fix, so each new Bugsink issue is
classified before anything is filed. Patterns are case-insensitive regular
expressions, matched against `<type>: <value>` (or the title):

- **Ignored**: matches an `ignorePatterns` entry. Acknowledged and dropped, for
  alarms that aren't bugs (data-quality checks that fire several times a
  minute, say).
- **Config**: matches a `configPatterns` entry. A missing secret or setting
  needs a human to set a value; a code change would only hide it. Filed once,
  for `HUMAN_REVIEWER`, labeled `bugsink:config`. If it's a code bug after all,
  assign the bot.
- **Burst**: same project and same signature as an open issue filed within
  `burstWindowMin` minutes. The signature is the error type and message with
  numbers, ids, hashes and quoted values blanked, so `GET /orders/123 timed
out` and `GET /orders/456 timed out` match. It's added to the first issue as
  a comment and resolved with it.
- Everything else is filed for the bot, unless its stacktrace is **stale**
  (below).

## Stale stacktraces

Before a Bugsink issue is filed for the bot, intake reads the latest event's
in-app stack frames and checks that their files still exist on the repo's
default branch. Frame paths are deployment paths (`/app/server.mjs`,
`/usr/src/app/pkg/views.py`), so each is tried as shorter and shorter
suffixes (`app/server.mjs`, then `server.mjs`). If **none** of the files
exists, the error comes from code that has since been removed: the issue is
filed already closed with the list of missing files, labeled
`bugsink:stale`, and resolved in Bugsink, without a Claude run. If the error
keeps coming after the current code is deployed, Bugsink reports a
regression and the issue reopens for the bot. When the check can't run
(Bugsink or Gitea errors, no in-app frames), the issue is filed as usual.

The built-in `configPatterns` catch `ImproperlyConfigured`, "not configured",
missing environment variables, settings, secrets and API keys, `KeyError` on
`*_KEY`/`_TOKEN`/`_SECRET`/`_URL` names, and invalid or expired credentials.
Global rules are set in the config file or on the Config page
(`bugsink.triage`), and a project's own on its repo's
[Settings tab](dashboard.md#project-settings) or under `projects`:

```yaml
bugsink:
  triage:
    configPatterns: [ImproperlyConfigured, "not configured"] # replaces the built-in list
    ignorePatterns: [] # dropped in every project
    burstWindowMin: 30 # default; 0 turns burst collapsing off
    projects:
      "3": # a Bugsink project id: patterns added to the global ones
        ignorePatterns: ["^DataQualityCheck"]
        burstWindowMin: 60
```

The dashboard's Overview shows the last 7 days' alerts per class (filed,
config, burst, ignored) once intake has seen any; `/status` reports the same
under `bugsink.last7d`.
