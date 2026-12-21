# Check contract

Each repo can declare what "green" means in `.dispatcher/checks.yml`: the
toolchain, the services, and the commands to run in order. The dispatcher runs
**that file**, not Claude's guess at what CI runs, and the repo's CI should run
the same commands. Then a red run in the dispatcher's container means the code
is red, not the image.

Without the file, nothing changes: Claude runs whatever the repo's CI runs and
reports it, and the dispatcher's comment says the checks were Claude's own.

## When it runs

1. **Baseline, before an implement run.** On a fresh branch (no commits over
   the default branch) the dispatcher runs the contract on the base commit. If
   it fails, the issue is blocked as an environment problem, with the failing
   step and the end of its output, and **no Claude run is started**. Fix the
   base branch or the environment (toolchain, `TEST_SERVICES`), then unblock.
2. **Before every push.** After an implement, fix-ci, review or rebase round,
   the contract runs on Claude's commits. If a step fails, nothing is pushed
   and the issue is blocked with the failure.

Claude is told the steps too, and is expected to run them itself before
finishing. The dispatcher's run is the gate.

## Format

```yaml
version: 1 # optional; 1 is the only version

# asdf pins for tools no version file pins. .tool-versions, .node-version,
# .python-version, .ruby-version and .nvmrc win, since CI reads those too.
toolchain:
  nodejs: "22.23.3"

# Services the checks need. Each is matched by URL scheme against
# TEST_SERVICES and handed to the steps in the named variable.
# postgres/postgresql, redis/rediss and mysql/mariadb are recognised;
# any other name matches a URL with that scheme.
services:
  postgres: { env: DATABASE_URL }
  redis: { env: REDIS_URL }

# Extra environment for every step. CI=true is always set.
env:
  RAILS_ENV: test

# Run in order with `sh -c` in the repo root; the first failure stops the run.
steps:
  - name: install
    run: bundle install
    timeoutMin: 15 # default 30, max 240
  - name: test
    run: bin/rails test
```

A declared service with no matching `TEST_SERVICES` URL fails the contract
before any step runs. The dispatcher doesn't start containers; services run
next to it (see [deploy.md](deploy.md#test-services)).

Steps run without the dispatcher's secrets (Gitea token, Claude credentials,
dashboard and Bugsink tokens) in their environment.

## Examples

### Node with pnpm

```yaml
version: 1
env:
  COREPACK_ENABLE_DOWNLOAD_PROMPT: "0"
services:
  postgres: { env: DATABASE_URL }
steps:
  - name: install
    run: corepack enable && pnpm install --frozen-lockfile
    timeoutMin: 10
  - name: lint
    run: pnpm lint
  - name: typecheck
    run: pnpm typecheck
  - name: test
    run: pnpm test
```

With CI running the same commands:

```yaml
- run: corepack enable && pnpm install --frozen-lockfile
- run: pnpm lint
- run: pnpm typecheck
- run: pnpm test
```

### Rails

```yaml
version: 1
services:
  postgres: { env: DATABASE_URL }
  redis: { env: REDIS_URL }
env:
  RAILS_ENV: test
steps:
  - name: install
    run: bundle install
    timeoutMin: 20
  - name: database
    run: bin/rails db:prepare
  - name: lint
    run: bundle exec rubocop
  - name: test
    run: bin/rails test
```

Ruby comes from `.ruby-version`. The services are shared with other runs, so
point `DATABASE_URL` at a database the checks may create and drop.

## Keeping CI in step

This repo's own contract is [`.dispatcher/checks.yml`](../.dispatcher/checks.yml),
and `test/ci-contract.test.ts` fails if `.gitea/workflows/ci.yml` stops
running the same commands in the same order. A similar test is worth copying
into other repos.
