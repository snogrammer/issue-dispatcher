# Adding a project

Everything here is done in the [dashboard](dashboard.md) and applies on the next
poll, with no redeploy.

## Once per instance

- `DASHBOARD_TOKEN` is set, so you can log in.
- `CONFIG_ENCRYPTION_KEY` is set, if projects will have a production API token
  (`openssl rand -base64 32`; [keep a backup](config.md#secrets-entered-in-the-dashboard)).
- `BUGSINK_URL`, `BUGSINK_API_TOKEN` and `BUGSINK_WEBHOOK_SECRET` are set, if
  Bugsink alerts should become issues ([bugsink.md](bugsink.md)).

## For each project

1. **Give the bot access.** In Gitea, add the bot to the repo as a collaborator
   with **Write** access, and set up
   [branch protection](../README.md#set-up-gitea).
2. **Watch it.** On **Projects**, under **All repositories**, switch **Watch**
   on. If the repo isn't listed, press **Refresh**. A repo that can't be watched
   says why.
3. **Map its Bugsink project** under **Bugsink projects**, and add the webhook
   alert in Bugsink ([step 3](bugsink.md)).
4. **Open the project's Settings tab** and fill in what applies:
   - **Deploy follow-through**: the deploy workflow, health URLs and a version
     URL, so an issue is done when its change is live, not when its PR merges
     ([details](config.md#post-merge-follow-through)).
   - **Production API**: save a base URL and notes, then set the token. Create a
     read-only key for this: it's the only thing keeping a run from changing
     production ([details](config.md#read-only-production-access)).
   - **Bugsink**: errors to ignore, or to hand to a person.
   - **Routing**: a model, effort or turn limit for this repo.
5. **Add a check contract** to the repo, so the dispatcher runs the same checks
   as CI before every push ([checks.md](checks.md)). The Settings tab shows it
   once it's on the default branch.
6. **Assign an issue to the bot.** It shows up on the Overview on the next poll.

## Settings that were there before

`REPOS`, `ORGS`, `BUGSINK_PROJECTS`, `PROD_API_TOKEN_*` and the config file keep
working, and show up in the dashboard with their source. There is nothing to
migrate. What env sets is changed in env.
