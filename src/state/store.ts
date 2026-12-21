import path from "node:path";

import Database from "better-sqlite3";

import type { ActiveState } from "../conventions.js";
import type { Phase } from "../config/schema.js";
import { ensureWritableDir } from "../fs.js";
import { MIGRATIONS } from "./migrations.js";

/**
 * Local, durable memory for things Gitea can't hold: which issue holds each
 * repo's slot, the Claude session to resume, fix-attempt counters, the global
 * rate-limit pause, and a log of runs with their cost.
 *
 * Invariant: a repo slot only ever points at an issue in an active state.
 * Terminal states (done, abandoned) are reached only through `release`, which
 * clears the slot in the same transaction.
 */

export type WorkState = ActiveState | "done" | "abandoned";

export interface IssueWork {
  repo: string;
  issue: number;
  state: WorkState;
  branch: string | null;
  /** The issue's open PR, if any: never more than one (sequential PRs, #85). */
  prStack: number[];
  sessionId: string | null;
  fixAttempts: number;
  lastSha: string | null;
  /** When `lastSha` last changed. */
  headSince: string | null;
  /** The merge commit once the PR merged, while the deploy is followed (#87). */
  mergedSha: string | null;
  mergedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkPatch {
  state?: ActiveState;
  branch?: string | null;
  prStack?: number[];
  sessionId?: string | null;
  fixAttempts?: number;
  /** Also records `headSince` when the SHA actually changes. */
  lastSha?: string | null;
  mergedSha?: string | null;
  mergedAt?: string | null;
}

export type PauseReason = "usage" | "auth";

export interface Governor {
  /** No run of any kind starts before this time (the usage limit was hit). */
  pausedUntil: Date | null;
  /** No new issue is picked up before this time (close to the limit). */
  pickupPausedUntil: Date | null;
  /** Why runs are paused: a usage limit, or credentials Claude Code can't use. */
  pauseReason: PauseReason | null;
  /** Consecutive rate limits without a known reset time; drives backoff. */
  backoffLevel: number;
  /** Set from the dashboard: no new issue is picked up until it's cleared. */
  manualPause: boolean;
}

export type RunExit = "success" | "error" | "timeout" | "rate_limited" | "aborted";

export interface RunStart {
  repo: string;
  issue: number;
  phase: Phase;
  model?: string | undefined;
  effort?: string | undefined;
  maxTurns?: number | undefined;
  sessionId?: string | undefined;
}

export interface RunResult {
  exit: RunExit;
  sessionId?: string | undefined;
  costUsd?: number | undefined;
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
  error?: string | undefined;
}

export interface RunRecord extends RunStart, Omit<RunResult, "exit"> {
  id: number;
  startedAt: string;
  /** Null while the run is still going (or if the process died mid-run). */
  endedAt: string | null;
  exit: RunExit | null;
}

export interface CostTotals {
  runs: number;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}

export interface CostSummary extends CostTotals {
  byRepo: (CostTotals & { repo: string })[];
}

export interface RunFilter {
  repo?: string | undefined;
  issue?: number | undefined;
  phase?: string | undefined;
  /** A run exit, or "running" for runs that haven't ended. */
  exit?: string | undefined;
  model?: string | undefined;
  /** Only runs with a smaller id (the next page). */
  before?: number | undefined;
  limit?: number | undefined;
}

export interface DailyCost extends CostTotals {
  /** UTC date, YYYY-MM-DD. */
  day: string;
}

export interface ModelCost extends CostTotals {
  /** Null when the run used the CLI's default model. */
  model: string | null;
}

/** One repo's run outcomes and finished work since a date (the dashboard's Projects page). */
export interface RepoStats extends CostTotals {
  repo: string;
  /** Finished runs per exit; unfinished runs are counted in `running`. */
  exits: Record<RunExit, number>;
  running: number;
  lastRunAt: string | null;
  /** Issues released as done or abandoned since the date. */
  done: number;
  abandoned: number;
}

/** Something that happened, for the dashboard's activity feed. */
export type ActivityEvent =
  | {
      kind: "run.started";
      at: string;
      repo: string;
      issue: number;
      runId: number;
      phase: Phase;
      model: string | null;
    }
  | {
      kind: "run.finished";
      at: string;
      repo: string;
      issue: number;
      runId: number;
      phase: Phase;
      model: string | null;
      exit: RunExit | null;
      costUsd: number | null;
      error: string | null;
    }
  | { kind: "work.done" | "work.abandoned"; at: string; repo: string; issue: number };

export interface ActivityFilter {
  repo?: string | undefined;
  /** Only events strictly before this ISO time (paging). */
  before?: string | undefined;
  limit?: number | undefined;
}

const RUN_EXITS: readonly RunExit[] = ["success", "error", "timeout", "rate_limited", "aborted"];

export type BugsinkLinkState = "open" | "resolved" | "frozen";

/** A Bugsink issue and the Gitea issue filed for it (see bugsink/intake.ts). */
export interface BugsinkLink {
  bugsinkIssue: string;
  project: number;
  repo: string;
  issue: number;
  state: BugsinkLinkState;
  /** Regressions since the last fix attempt was started by a human or by filing. */
  regressions: number;
  /** When the current fix attempt began; only work finished after it counts as the fix. */
  attemptAt: string;
  /** The root-cause signature (bugsink/triage.ts), for collapsing bursts. */
  signature?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type BugsinkLinkInput = Omit<BugsinkLink, "createdAt" | "updatedAt">;

interface BugsinkLinkRow {
  bugsink_issue: string;
  project: number;
  repo: string;
  issue: number;
  state: BugsinkLinkState;
  regressions: number;
  attempt_at: string;
  signature: string | null;
  created_at: string;
  updated_at: string;
}

/** A queued digest item: `item` is the JSON of a questions Item. */
export interface DigestRow {
  id: number;
  repo: string;
  issue: number;
  issueTitle: string;
  item: string;
}

/** A secret as stored: ciphertext, and what it's bound to. */
export interface SealedSecret {
  repo: string;
  name: string;
  /** The origin it may be sent to. */
  origin: string;
  iv: Buffer;
  tag: Buffer;
  ciphertext: Buffer;
  updatedAt: string;
}

const SELECT_SECRET =
  "SELECT repo, name, origin, iv, tag, ciphertext, updated_at AS updatedAt FROM secret";

/** What intake did with alerts, per class (bugsink/triage.ts). */
export type TriageCounts = Record<"filed" | "config" | "ignored" | "burst" | "stale", number>;

export class SlotOccupiedError extends Error {
  override name = "SlotOccupiedError";

  constructor(
    readonly repo: string,
    readonly heldBy: number,
  ) {
    super(`${repo} is already working on #${String(heldBy)}`);
  }
}

export interface StoreOptions {
  now?: () => Date;
}

interface WorkRow {
  repo: string;
  issue: number;
  state: WorkState;
  branch: string | null;
  pr_stack: string;
  session_id: string | null;
  fix_attempts: number;
  last_sha: string | null;
  head_since: string | null;
  merged_sha: string | null;
  merged_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RunRow {
  id: number;
  repo: string;
  issue: number;
  phase: Phase;
  model: string | null;
  effort: string | null;
  max_turns: number | null;
  session_id: string | null;
  started_at: string;
  ended_at: string | null;
  exit: RunExit | null;
  cost_usd: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  error: string | null;
}

const DB_FILE = "dispatcher.db";

/** Aggregate columns shared by the cost queries. */
const TOTALS = `COUNT(*) AS runs, COALESCE(SUM(cost_usd), 0) AS cost_usd,
  COALESCE(SUM(input_tokens), 0) AS input_tokens,
  COALESCE(SUM(output_tokens), 0) AS output_tokens`;

interface TotalsRow {
  runs: number;
  cost_usd: number;
  input_tokens: number;
  output_tokens: number;
}

function toTotals(row: TotalsRow): CostTotals {
  return {
    runs: row.runs,
    costUsd: row.cost_usd,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
  };
}

export class StateStore {
  private readonly now: () => Date;

  private constructor(
    private readonly db: Database.Database,
    options: StoreOptions,
  ) {
    this.now = options.now ?? (() => new Date());
    migrate(db);
  }

  /** Open (creating if needed) the database under `dataDir`. */
  static open(dataDir: string, options: StoreOptions = {}): StateStore {
    ensureWritableDir(dataDir, "Data directory");
    const file = path.join(dataDir, DB_FILE);
    let db: Database.Database;
    try {
      db = new Database(file);
    } catch (error) {
      throw new Error(`Unable to open state database ${file}`, { cause: error });
    }
    db.pragma("journal_mode = WAL");
    return new StateStore(db, options);
  }

  static inMemory(options: StoreOptions = {}): StateStore {
    return new StateStore(new Database(":memory:"), options);
  }

  close(): void {
    this.db.close();
  }

  // --- Repo slots and issue work --------------------------------------------

  /** The issue currently holding `repo`'s slot, if any. */
  activeIssue(repo: string): number | null {
    const row = this.db.prepare("SELECT active_issue FROM repo_slot WHERE repo = ?").get(repo) as
      { active_issue: number | null } | undefined;
    return row?.active_issue ?? null;
  }

  /** Work for every repo whose slot is held. */
  activeWork(): IssueWork[] {
    const rows = this.db
      .prepare(
        `SELECT w.* FROM repo_slot s
         JOIN issue_work w ON w.repo = s.repo AND w.issue = s.active_issue
         ORDER BY s.repo`,
      )
      .all() as WorkRow[];
    return rows.map(toWork);
  }

  getWork(repo: string, issue: number): IssueWork | undefined {
    const row = this.db
      .prepare("SELECT * FROM issue_work WHERE repo = ? AND issue = ?")
      .get(repo, issue) as WorkRow | undefined;
    return row && toWork(row);
  }

  /**
   * Take `repo`'s slot for `issue`. Idempotent for the issue already holding
   * it (its progress is kept). Re-claiming an issue that previously finished or
   * was abandoned starts it fresh. Throws SlotOccupiedError if another issue
   * holds the slot.
   */
  claim(
    repo: string,
    issue: number,
    initial: { state?: ActiveState; branch?: string } = {},
  ): IssueWork {
    return this.db.transaction(() => {
      const held = this.activeIssue(repo);
      if (held !== null && held !== issue) throw new SlotOccupiedError(repo, held);

      const now = this.timestamp();
      const existing = this.getWork(repo, issue);
      if (existing === undefined) {
        this.db
          .prepare(
            `INSERT INTO issue_work (repo, issue, state, branch, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(repo, issue, initial.state ?? "working", initial.branch ?? null, now, now);
      } else if (held === null) {
        // Not holding the slot means the previous attempt ended; start over.
        this.db
          .prepare(
            `UPDATE issue_work SET state = ?, branch = ?, pr_stack = '[]', session_id = NULL,
               fix_attempts = 0, last_sha = NULL, head_since = NULL, merged_sha = NULL,
               merged_at = NULL, updated_at = ?
             WHERE repo = ? AND issue = ?`,
          )
          .run(initial.state ?? "working", initial.branch ?? null, now, repo, issue);
      } else if (initial.state !== undefined || initial.branch !== undefined) {
        this.patchWork(repo, issue, {
          ...(initial.state === undefined ? {} : { state: initial.state }),
          ...(initial.branch === undefined ? {} : { branch: initial.branch }),
        });
      }

      this.db
        .prepare(
          `INSERT INTO repo_slot (repo, active_issue, updated_at) VALUES (?, ?, ?)
           ON CONFLICT (repo) DO UPDATE SET active_issue = excluded.active_issue,
             updated_at = excluded.updated_at`,
        )
        .run(repo, issue, now);
      return this.requireWork(repo, issue);
    })();
  }

  /** Free `repo`'s slot, recording how the held issue ended. No-op if free. */
  release(repo: string, outcome: "done" | "abandoned"): IssueWork | undefined {
    return this.db.transaction(() => {
      const held = this.activeIssue(repo);
      if (held === null) return undefined;
      const now = this.timestamp();
      this.db
        .prepare("UPDATE issue_work SET state = ?, updated_at = ? WHERE repo = ? AND issue = ?")
        .run(outcome, now, repo, held);
      this.db
        .prepare("UPDATE repo_slot SET active_issue = NULL, updated_at = ? WHERE repo = ?")
        .run(now, repo);
      return this.getWork(repo, held);
    })();
  }

  /** Update progress on an issue that holds its repo's slot. */
  updateWork(repo: string, issue: number, patch: WorkPatch): IssueWork {
    return this.db.transaction(() => {
      if (this.activeIssue(repo) !== issue) {
        throw new Error(`#${String(issue)} does not hold the ${repo} slot`);
      }
      this.patchWork(repo, issue, patch);
      return this.requireWork(repo, issue);
    })();
  }

  // --- Instance lease -------------------------------------------------------

  /**
   * Take or renew the lease on this database for `holder`. Fails while
   * another holder's heartbeat is younger than `staleMs`; an older one is
   * taken over (its process is gone or hung). Immediate, so two processes
   * can't both win.
   */
  acquireLease(holder: string, staleMs: number): { ok: true } | { ok: false; holder: string } {
    return this.db
      .transaction(() => {
        const row = this.db
          .prepare("SELECT holder, heartbeat_at FROM instance_lease WHERE id = 1")
          .get() as { holder: string; heartbeat_at: string } | undefined;
        const now = this.now();
        if (
          row !== undefined &&
          row.holder !== holder &&
          now.getTime() - Date.parse(row.heartbeat_at) < staleMs
        ) {
          return { ok: false as const, holder: row.holder };
        }
        this.db
          .prepare(
            `INSERT INTO instance_lease (id, holder, heartbeat_at) VALUES (1, ?, ?)
             ON CONFLICT (id) DO UPDATE SET holder = excluded.holder, heartbeat_at = excluded.heartbeat_at`,
          )
          .run(holder, now.toISOString());
        return { ok: true as const };
      })
      .immediate();
  }

  /** Give the lease up (on a clean stop), if `holder` has it. */
  releaseLease(holder: string): void {
    this.db.prepare("DELETE FROM instance_lease WHERE id = 1 AND holder = ?").run(holder);
  }

  // --- Governor -------------------------------------------------------------

  getGovernor(): Governor {
    const rows = this.db.prepare("SELECT key, value FROM governor").all() as {
      key: string;
      value: string;
    }[];
    const values = new Map(rows.map((row) => [row.key, row.value]));
    const date = (key: string) => {
      const value = values.get(key);
      return value === undefined ? null : new Date(value);
    };
    return {
      pausedUntil: date("paused_until"),
      pickupPausedUntil: date("pickup_paused_until"),
      pauseReason: pauseReason(values.get("pause_reason")),
      backoffLevel: Number(values.get("backoff_level") ?? 0),
      manualPause: values.get("manual_pause") === "1",
    };
  }

  setGovernor(patch: Partial<Governor>): Governor {
    this.db.transaction(() => {
      const dates: [keyof Governor, string][] = [
        ["pausedUntil", "paused_until"],
        ["pickupPausedUntil", "pickup_paused_until"],
      ];
      for (const [field, key] of dates) {
        const value = patch[field];
        if (value === undefined) continue;
        if (value === null) this.db.prepare("DELETE FROM governor WHERE key = ?").run(key);
        else if (value instanceof Date) this.setGovernorValue(key, value.toISOString());
      }
      if (patch.pauseReason === null) {
        this.db.prepare("DELETE FROM governor WHERE key = 'pause_reason'").run();
      } else if (patch.pauseReason !== undefined) {
        this.setGovernorValue("pause_reason", patch.pauseReason);
      }
      if (patch.backoffLevel !== undefined) {
        this.setGovernorValue("backoff_level", String(patch.backoffLevel));
      }
      if (patch.manualPause === true) this.setGovernorValue("manual_pause", "1");
      if (patch.manualPause === false) {
        this.db.prepare("DELETE FROM governor WHERE key = 'manual_pause'").run();
      }
    })();
    return this.getGovernor();
  }

  // --- Run log --------------------------------------------------------------

  startRun(run: RunStart): number {
    const result = this.db
      .prepare(
        `INSERT INTO runs (repo, issue, phase, model, effort, max_turns, session_id, started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        run.repo,
        run.issue,
        run.phase,
        run.model ?? null,
        run.effort ?? null,
        run.maxTurns ?? null,
        run.sessionId ?? null,
        this.timestamp(),
      );
    return Number(result.lastInsertRowid);
  }

  finishRun(id: number, result: RunResult): void {
    const info = this.db
      .prepare(
        `UPDATE runs SET ended_at = ?, exit = ?, session_id = COALESCE(?, session_id),
           cost_usd = ?, input_tokens = ?, output_tokens = ?, error = ?
         WHERE id = ?`,
      )
      .run(
        this.timestamp(),
        result.exit,
        result.sessionId ?? null,
        result.costUsd ?? null,
        result.inputTokens ?? null,
        result.outputTokens ?? null,
        result.error ?? null,
        id,
      );
    if (info.changes === 0) throw new Error(`no run with id ${String(id)}`);
  }

  /** Most recent runs first. */
  recentRuns(limit = 20, repo?: string): RunRecord[] {
    const rows = (
      repo === undefined
        ? this.db.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT ?").all(limit)
        : this.db
            .prepare("SELECT * FROM runs WHERE repo = ? ORDER BY id DESC LIMIT ?")
            .all(repo, limit)
    ) as RunRow[];
    return rows.map(toRun);
  }

  /** Runs matching `filter`, most recent first; page with `before` = the last id seen. */
  listRuns(filter: RunFilter = {}): RunRecord[] {
    const where: string[] = [];
    const values: unknown[] = [];
    const add = (clause: string, value: unknown) => {
      where.push(clause);
      values.push(value);
    };
    if (filter.repo !== undefined) add("repo = ?", filter.repo);
    if (filter.issue !== undefined) add("issue = ?", filter.issue);
    if (filter.phase !== undefined) add("phase = ?", filter.phase);
    if (filter.exit === "running") where.push("ended_at IS NULL");
    else if (filter.exit !== undefined) add("exit = ?", filter.exit);
    if (filter.model !== undefined) add("model = ?", filter.model);
    if (filter.before !== undefined) add("id < ?", filter.before);
    const sql = `SELECT * FROM runs ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY id DESC LIMIT ?`;
    const rows = this.db.prepare(sql).all(...values, filter.limit ?? 50) as RunRow[];
    return rows.map(toRun);
  }

  /** Totals per UTC day for runs started at or after `since` (in one repo if given), oldest first. */
  costByDay(since: Date, repo?: string): DailyCost[] {
    const rows = this.db
      .prepare(
        `SELECT substr(started_at, 1, 10) AS day, ${TOTALS}
         FROM runs WHERE started_at >= ? AND (? IS NULL OR repo = ?) GROUP BY day ORDER BY day`,
      )
      .all(since.toISOString(), repo ?? null, repo ?? null) as (TotalsRow & { day: string })[];
    return rows.map((row) => ({ day: row.day, ...toTotals(row) }));
  }

  /**
   * Totals per model for runs started at or after `since` (all time if omitted; in one repo if
   * given), costliest first.
   */
  costByModel(since?: Date, repo?: string): ModelCost[] {
    const rows = this.db
      .prepare(
        `SELECT model, ${TOTALS}
         FROM runs WHERE started_at >= ? AND (? IS NULL OR repo = ?)
         GROUP BY model ORDER BY cost_usd DESC`,
      )
      .all(since?.toISOString() ?? "", repo ?? null, repo ?? null) as (TotalsRow & {
      model: string | null;
    })[];
    return rows.map((row) => ({ model: row.model, ...toTotals(row) }));
  }

  /**
   * Per-repo run outcomes, spend and released work since `since`, by repo name. Repos with
   * neither runs nor released work in the period are left out.
   */
  repoStats(since: Date): RepoStats[] {
    const from = since.toISOString();
    const runRows = this.db
      .prepare(
        `SELECT repo, exit, ${TOTALS}, MAX(started_at) AS last_run_at
         FROM runs WHERE started_at >= ? GROUP BY repo, exit`,
      )
      .all(from) as (TotalsRow & {
      repo: string;
      exit: RunExit | null;
      last_run_at: string;
    })[];
    const workRows = this.db
      .prepare(
        `SELECT repo, state, COUNT(*) AS n FROM issue_work
         WHERE state IN ('done', 'abandoned') AND updated_at >= ? GROUP BY repo, state`,
      )
      .all(from) as { repo: string; state: "done" | "abandoned"; n: number }[];

    const byRepo = new Map<string, RepoStats>();
    const entry = (repo: string): RepoStats => {
      let stats = byRepo.get(repo);
      if (stats === undefined) {
        stats = {
          repo,
          runs: 0,
          costUsd: 0,
          inputTokens: 0,
          outputTokens: 0,
          exits: Object.fromEntries(RUN_EXITS.map((exit) => [exit, 0])) as Record<RunExit, number>,
          running: 0,
          lastRunAt: null,
          done: 0,
          abandoned: 0,
        };
        byRepo.set(repo, stats);
      }
      return stats;
    };
    for (const row of runRows) {
      const stats = entry(row.repo);
      stats.runs += row.runs;
      stats.costUsd += row.cost_usd;
      stats.inputTokens += row.input_tokens;
      stats.outputTokens += row.output_tokens;
      if (row.exit === null) stats.running += row.runs;
      else stats.exits[row.exit] += row.runs;
      if (stats.lastRunAt === null || row.last_run_at > stats.lastRunAt)
        stats.lastRunAt = row.last_run_at;
    }
    for (const row of workRows) entry(row.repo)[row.state] = row.n;
    return [...byRepo.values()].sort((a, b) => a.repo.localeCompare(b.repo));
  }

  /**
   * What happened, newest first: runs starting and finishing, and issues released as done or
   * abandoned. Page with `before` = the `at` of the last event seen.
   */
  activity(filter: ActivityFilter = {}): ActivityEvent[] {
    const limit = filter.limit ?? 50;
    const before = filter.before ?? "9999";
    const repo = filter.repo ?? null;
    const runs = this.db
      .prepare(
        `SELECT * FROM runs WHERE (? IS NULL OR repo = ?)
           AND (started_at < ? OR (ended_at IS NOT NULL AND ended_at < ?))
         ORDER BY CASE WHEN ended_at IS NOT NULL AND ended_at < ? THEN ended_at
           ELSE started_at END DESC LIMIT ?`,
      )
      .all(repo, repo, before, before, before, limit) as RunRow[];
    const released = this.db
      .prepare(
        `SELECT repo, issue, state, updated_at FROM issue_work
         WHERE state IN ('done', 'abandoned') AND (? IS NULL OR repo = ?) AND updated_at < ?
         ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(repo, repo, before, limit) as Pick<WorkRow, "repo" | "issue" | "state" | "updated_at">[];

    const events: ActivityEvent[] = [];
    for (const run of runs) {
      const base = {
        repo: run.repo,
        issue: run.issue,
        runId: run.id,
        phase: run.phase,
        model: run.model,
      };
      if (run.started_at < before)
        events.push({ kind: "run.started", at: run.started_at, ...base });
      if (run.ended_at !== null && run.ended_at < before) {
        events.push({
          kind: "run.finished",
          at: run.ended_at,
          ...base,
          exit: run.exit,
          costUsd: run.cost_usd,
          error: run.error,
        });
      }
    }
    for (const row of released) {
      events.push({
        kind: row.state === "done" ? "work.done" : "work.abandoned",
        at: row.updated_at,
        repo: row.repo,
        issue: row.issue,
      });
    }
    // Each run is ranked by its newest event before the cursor, so the newest `limit` events
    // are all among the rows fetched. Events sharing the cursor's exact millisecond on a page
    // boundary can be skipped; timestamps are ms-precise, so that's accepted.
    return events.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? 1 : -1)).slice(0, limit);
  }

  // --- Bugsink links --------------------------------------------------------

  getBugsinkLink(bugsinkIssue: string): BugsinkLink | undefined {
    const row = this.db
      .prepare("SELECT * FROM bugsink_link WHERE bugsink_issue = ?")
      .get(bugsinkIssue) as BugsinkLinkRow | undefined;
    return row === undefined ? undefined : toBugsinkLink(row);
  }

  bugsinkLinks(states: readonly BugsinkLinkState[]): BugsinkLink[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM bugsink_link WHERE state IN (${states.map(() => "?").join(", ")})
         ORDER BY created_at`,
      )
      .all(...states) as BugsinkLinkRow[];
    return rows.map(toBugsinkLink);
  }

  /** Insert or replace a link; `createdAt` is kept from the first save. */
  saveBugsinkLink(link: BugsinkLinkInput): BugsinkLink {
    const now = this.timestamp();
    this.db
      .prepare(
        `INSERT INTO bugsink_link (bugsink_issue, project, repo, issue, state, regressions,
           attempt_at, signature, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (bugsink_issue) DO UPDATE SET project = excluded.project,
           repo = excluded.repo, issue = excluded.issue, state = excluded.state,
           regressions = excluded.regressions, attempt_at = excluded.attempt_at,
           signature = COALESCE(excluded.signature, bugsink_link.signature),
           updated_at = excluded.updated_at`,
      )
      .run(
        link.bugsinkIssue,
        link.project,
        link.repo,
        link.issue,
        link.state,
        link.regressions,
        link.attemptAt,
        link.signature ?? null,
        now,
        now,
      );
    const saved = this.getBugsinkLink(link.bugsinkIssue);
    if (saved === undefined) throw new Error(`bugsink link ${link.bugsinkIssue} was not saved`);
    return saved;
  }

  /**
   * The open link a burst attaches to: the oldest one in `project` with the
   * same signature, filed at or after `since`.
   */
  findBurstLink(project: number, signature: string, since: string): BugsinkLink | undefined {
    const row = this.db
      .prepare(
        `SELECT * FROM bugsink_link
         WHERE project = ? AND signature = ? AND state = 'open' AND created_at >= ?
         ORDER BY created_at LIMIT 1`,
      )
      .get(project, signature, since) as BugsinkLinkRow | undefined;
    return row === undefined ? undefined : toBugsinkLink(row);
  }

  /** Count one alert in its triage class, for today. */
  countTriage(project: number, triageClass: keyof TriageCounts): void {
    this.db
      .prepare(
        `INSERT INTO bugsink_triage (day, project, class, count) VALUES (?, ?, ?, 1)
         ON CONFLICT (day, project, class) DO UPDATE SET count = count + 1`,
      )
      .run(this.timestamp().slice(0, 10), project, triageClass);
  }

  /** Alerts per triage class since `sinceDay` (YYYY-MM-DD), all projects. */
  triageCounts(sinceDay: string): TriageCounts {
    const counts: TriageCounts = { filed: 0, config: 0, ignored: 0, burst: 0, stale: 0 };
    const rows = this.db
      .prepare(
        "SELECT class, SUM(count) AS total FROM bugsink_triage WHERE day >= ? GROUP BY class",
      )
      .all(sinceDay) as { class: keyof TriageCounts; total: number }[];
    for (const row of rows) if (row.class in counts) counts[row.class] = row.total;
    return counts;
  }

  // --- Status comments and the digest (#90) ---------------------------------

  getStatusComment(repo: string, issue: number): { commentId: number | null; timeline: string } {
    const row = this.db
      .prepare("SELECT comment_id, timeline FROM status_comment WHERE repo = ? AND issue = ?")
      .get(repo, issue) as { comment_id: number | null; timeline: string } | undefined;
    return { commentId: row?.comment_id ?? null, timeline: row?.timeline ?? "[]" };
  }

  saveStatusComment(repo: string, issue: number, commentId: number, timeline: string): void {
    this.db
      .prepare(
        `INSERT INTO status_comment (repo, issue, comment_id, timeline) VALUES (?, ?, ?, ?)
         ON CONFLICT (repo, issue) DO UPDATE SET comment_id = excluded.comment_id,
           timeline = excluded.timeline`,
      )
      .run(repo, issue, commentId, timeline);
  }

  /** Queue items for the daily digest; an item already queued for the issue is skipped. */
  addDigestItems(
    repo: string,
    issue: number,
    issueTitle: string,
    items: readonly { key: string; json: string }[],
  ): number {
    const insert = this.db.prepare(
      `INSERT OR IGNORE INTO digest_item (repo, issue, issue_title, key, item, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const now = this.timestamp();
    let added = 0;
    for (const item of items) {
      added += insert.run(repo, issue, issueTitle, item.key, item.json, now).changes;
    }
    return added;
  }

  pendingDigest(): DigestRow[] {
    return this.db
      .prepare(
        `SELECT id, repo, issue, issue_title AS issueTitle, item FROM digest_item
         WHERE posted_at IS NULL ORDER BY repo, issue, id`,
      )
      .all() as DigestRow[];
  }

  markDigestPosted(ids: readonly number[]): void {
    const mark = this.db.prepare("UPDATE digest_item SET posted_at = ? WHERE id = ?");
    const now = this.timestamp();
    this.db.transaction(() => {
      for (const id of ids) mark.run(now, id);
    })();
  }

  getSetting(key: string): string | undefined {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
      { value: string } | undefined;
    return row?.value;
  }

  setSetting(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, value);
  }

  // --- Secrets (encrypted by src/secrets.ts) ---------------------------------

  getSecret(repo: string, name: string): SealedSecret | undefined {
    return this.db.prepare(`${SELECT_SECRET} WHERE repo = ? AND name = ?`).get(repo, name) as
      SealedSecret | undefined;
  }

  listSecrets(): SealedSecret[] {
    return this.db.prepare(`${SELECT_SECRET} ORDER BY repo, name`).all() as SealedSecret[];
  }

  saveSecret(secret: Omit<SealedSecret, "updatedAt">): void {
    this.db
      .prepare(
        `INSERT INTO secret (repo, name, origin, iv, tag, ciphertext, updated_at)
         VALUES (@repo, @name, @origin, @iv, @tag, @ciphertext, @updatedAt)
         ON CONFLICT (repo, name) DO UPDATE SET
           origin = excluded.origin, iv = excluded.iv, tag = excluded.tag,
           ciphertext = excluded.ciphertext, updated_at = excluded.updated_at`,
      )
      .run({ ...secret, updatedAt: this.now().toISOString() });
  }

  deleteSecret(repo: string, name: string): void {
    this.db.prepare("DELETE FROM secret WHERE repo = ? AND name = ?").run(repo, name);
  }

  // --- Settings -------------------------------------------------------------

  /** Config overrides saved from the dashboard (see config/overrides.ts). */
  getConfigOverrides(): Record<string, unknown> {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key = 'config_overrides'")
      .get() as { value: string } | undefined;
    return row === undefined ? {} : (JSON.parse(row.value) as Record<string, unknown>);
  }

  setConfigOverrides(overrides: Record<string, unknown>): void {
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES ('config_overrides', ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      )
      .run(JSON.stringify(overrides));
  }

  /** Runs, cost and tokens per repo for runs started at or after `since` (all time if omitted). */
  costSummary(since?: Date): CostSummary {
    const rows = this.db
      .prepare(
        `SELECT repo, COUNT(*) AS runs, COALESCE(SUM(cost_usd), 0) AS cost_usd,
           COALESCE(SUM(input_tokens), 0) AS input_tokens,
           COALESCE(SUM(output_tokens), 0) AS output_tokens
         FROM runs WHERE started_at >= ? GROUP BY repo ORDER BY repo`,
      )
      .all(since?.toISOString() ?? "") as {
      repo: string;
      runs: number;
      cost_usd: number;
      input_tokens: number;
      output_tokens: number;
    }[];
    const byRepo = rows.map((row) => ({
      repo: row.repo,
      runs: row.runs,
      costUsd: row.cost_usd,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
    }));
    return {
      runs: byRepo.reduce((sum, r) => sum + r.runs, 0),
      costUsd: byRepo.reduce((sum, r) => sum + r.costUsd, 0),
      inputTokens: byRepo.reduce((sum, r) => sum + r.inputTokens, 0),
      outputTokens: byRepo.reduce((sum, r) => sum + r.outputTokens, 0),
      byRepo,
    };
  }

  // --- Internals ------------------------------------------------------------

  private patchWork(repo: string, issue: number, patch: WorkPatch): void {
    const columns: Record<keyof WorkPatch, string> = {
      state: "state",
      branch: "branch",
      prStack: "pr_stack",
      sessionId: "session_id",
      fixAttempts: "fix_attempts",
      lastSha: "last_sha",
      mergedSha: "merged_sha",
      mergedAt: "merged_at",
    };
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const key of Object.keys(columns) as (keyof WorkPatch)[]) {
      if (patch[key] === undefined) continue;
      sets.push(`${columns[key]} = ?`);
      values.push(key === "prStack" ? JSON.stringify(patch[key]) : patch[key]);
    }
    if (patch.lastSha !== undefined && patch.lastSha !== this.getWork(repo, issue)?.lastSha) {
      sets.push("head_since = ?");
      values.push(patch.lastSha === null ? null : this.timestamp());
    }
    sets.push("updated_at = ?");
    values.push(this.timestamp(), repo, issue);
    this.db
      .prepare(`UPDATE issue_work SET ${sets.join(", ")} WHERE repo = ? AND issue = ?`)
      .run(...values);
  }

  private requireWork(repo: string, issue: number): IssueWork {
    const work = this.getWork(repo, issue);
    if (work === undefined) throw new Error(`no work recorded for ${repo}#${String(issue)}`);
    return work;
  }

  private setGovernorValue(key: string, value: string): void {
    this.db
      .prepare(
        "INSERT INTO governor (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      )
      .run(key, value);
  }

  private timestamp(): string {
    return this.now().toISOString();
  }
}

/** The stored pause reason; pauses from before it was recorded have none. */
function pauseReason(value: string | undefined): PauseReason | null {
  if (value === "usage" || value === "auth") return value;
  return null;
}

function migrate(db: Database.Database): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  if (current > MIGRATIONS.length) {
    throw new Error(
      `database schema version ${String(current)} is newer than this build supports (${String(MIGRATIONS.length)}); refusing to downgrade`,
    );
  }
  for (let version = current; version < MIGRATIONS.length; version++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[version] ?? "");
      db.pragma(`user_version = ${String(version + 1)}`);
    })();
  }
}

function toWork(row: WorkRow): IssueWork {
  return {
    repo: row.repo,
    issue: row.issue,
    state: row.state,
    branch: row.branch,
    prStack: JSON.parse(row.pr_stack) as number[],
    sessionId: row.session_id,
    fixAttempts: row.fix_attempts,
    lastSha: row.last_sha,
    headSince: row.head_since,
    mergedSha: row.merged_sha,
    mergedAt: row.merged_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toBugsinkLink(row: BugsinkLinkRow): BugsinkLink {
  return {
    bugsinkIssue: row.bugsink_issue,
    project: row.project,
    repo: row.repo,
    issue: row.issue,
    state: row.state,
    regressions: row.regressions,
    attemptAt: row.attempt_at,
    signature: row.signature,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toRun(row: RunRow): RunRecord {
  return {
    id: row.id,
    repo: row.repo,
    issue: row.issue,
    phase: row.phase,
    model: row.model ?? undefined,
    effort: row.effort ?? undefined,
    maxTurns: row.max_turns ?? undefined,
    sessionId: row.session_id ?? undefined,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    exit: row.exit,
    costUsd: row.cost_usd ?? undefined,
    inputTokens: row.input_tokens ?? undefined,
    outputTokens: row.output_tokens ?? undefined,
    error: row.error ?? undefined,
  };
}
