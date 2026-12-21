/**
 * Schema migrations, applied in order. The database's `PRAGMA user_version`
 * records how many have run. Append new migrations; never edit a shipped one.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE repo_slot (
    repo         TEXT PRIMARY KEY,
    active_issue INTEGER,
    updated_at   TEXT NOT NULL
  );

  CREATE TABLE issue_work (
    repo         TEXT NOT NULL,
    issue        INTEGER NOT NULL,
    state        TEXT NOT NULL
                 CHECK (state IN ('working', 'in-review', 'blocked', 'done', 'abandoned')),
    branch       TEXT,
    pr_stack     TEXT NOT NULL DEFAULT '[]',
    session_id   TEXT,
    fix_attempts INTEGER NOT NULL DEFAULT 0,
    last_sha     TEXT,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL,
    PRIMARY KEY (repo, issue)
  );

  CREATE TABLE governor (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE runs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    repo          TEXT NOT NULL,
    issue         INTEGER NOT NULL,
    phase         TEXT NOT NULL,
    model         TEXT,
    effort        TEXT,
    max_turns     INTEGER,
    session_id    TEXT,
    started_at    TEXT NOT NULL,
    ended_at      TEXT,
    exit          TEXT,
    cost_usd      REAL,
    input_tokens  INTEGER,
    output_tokens INTEGER,
    error         TEXT
  );

  CREATE INDEX runs_by_issue ON runs (repo, issue);
  `,
  `
  -- When last_sha last changed: how long a PR head has waited for CI.
  ALTER TABLE issue_work ADD COLUMN head_since TEXT;
  `,
  `
  -- Set when the PR below this one in a stack merged and this branch still
  -- carries that PR's original commits (up to this SHA) and needs a rebase.
  ALTER TABLE issue_work ADD COLUMN rebase_from TEXT;
  `,
  `
  -- Small documents the dispatcher keeps for itself, e.g. dashboard config overrides.
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Run history and cost charts filter by start time.
  CREATE INDEX runs_by_start ON runs (started_at);
  `,
  `
  -- Which dispatcher process owns this database, so two never work the same
  -- issues (#52). One row; the holder heartbeats it every poll.
  CREATE TABLE instance_lease (
    id           INTEGER PRIMARY KEY CHECK (id = 1),
    holder       TEXT NOT NULL,
    heartbeat_at TEXT NOT NULL
  );
  `,
  `
  -- Bugsink issues filed as Gitea issues (#69). attempt_at is when the
  -- current fix attempt began: only work finished after it resolves Bugsink.
  CREATE TABLE bugsink_link (
    bugsink_issue TEXT PRIMARY KEY,
    project       INTEGER NOT NULL,
    repo          TEXT NOT NULL,
    issue         INTEGER NOT NULL,
    state         TEXT NOT NULL CHECK (state IN ('open', 'resolved', 'frozen')),
    regressions   INTEGER NOT NULL DEFAULT 0,
    attempt_at    TEXT NOT NULL,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
  );
  CREATE INDEX bugsink_link_by_state ON bugsink_link (state);
  `,
  `
  -- Stacked PRs are gone (one open PR per repo, sequential PRs), and with them
  -- the rebase of a stack's next branch.
  ALTER TABLE issue_work DROP COLUMN rebase_from;
  `,
  `
  -- Post-merge follow-through (#87): the merge commit being followed into
  -- production, and when it merged (the deploy timeout counts from there).
  ALTER TABLE issue_work ADD COLUMN merged_sha TEXT;
  ALTER TABLE issue_work ADD COLUMN merged_at TEXT;
  `,
  `
  -- Bugsink triage (#89): a link's root-cause signature, so a burst of alerts
  -- with one cause shares one Gitea issue; and alert counts per class per day.
  ALTER TABLE bugsink_link ADD COLUMN signature TEXT;
  CREATE INDEX bugsink_link_by_signature ON bugsink_link (project, signature);

  CREATE TABLE bugsink_triage (
    day     TEXT NOT NULL,
    project INTEGER NOT NULL,
    class   TEXT NOT NULL,
    count   INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, project, class)
  );
  `,
  `
  -- Quieter by default (#90): each issue's one status comment, edited in
  -- place, and the non-blocking questions that wait for the daily digest.
  CREATE TABLE status_comment (
    repo       TEXT NOT NULL,
    issue      INTEGER NOT NULL,
    comment_id INTEGER,
    timeline   TEXT NOT NULL DEFAULT '[]',
    PRIMARY KEY (repo, issue)
  );

  CREATE TABLE digest_item (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    repo       TEXT NOT NULL,
    issue      INTEGER NOT NULL,
    issue_title TEXT NOT NULL,
    key        TEXT NOT NULL,
    item       TEXT NOT NULL,
    created_at TEXT NOT NULL,
    posted_at  TEXT,
    UNIQUE (repo, issue, key)
  );
  CREATE INDEX digest_item_pending ON digest_item (posted_at);
  `,
  `
  -- Per-project secrets from the dashboard (#102), encrypted; see src/secrets.ts.
  CREATE TABLE secret (
    repo       TEXT NOT NULL,
    name       TEXT NOT NULL,
    origin     TEXT NOT NULL,
    iv         BLOB NOT NULL,
    tag        BLOB NOT NULL,
    ciphertext BLOB NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (repo, name)
  );
  `,
];
