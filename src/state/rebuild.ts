import { issueFromBranch, stateFromLabels, type ActiveState } from "../conventions.js";
import type { GiteaClient } from "../gitea/client.js";
import type { RepoRef } from "../gitea/types.js";
import type { StateStore } from "./store.js";

/**
 * Reconcile the local store with Gitea, which is the source of truth for
 * which issue each repo is working on. Run at startup (so a lost or stale
 * database heals itself) and on each reconcile pass.
 *
 * From Gitea: the active issue (open, assigned to the bot, carrying a state
 * label), its state, and its open PR. From the store, kept when the same
 * issue is still active: the Claude session ID and fix-attempt count, which
 * Gitea has no record of. If the database was lost those reset, and the next
 * run starts a fresh Claude session.
 *
 * Ordering rule for the engine: add the state label in Gitea *before* claiming
 * the slot locally, and release locally *before* removing the label, so a
 * rebuild running in between never drops live work.
 */

export type RebuildClient = Pick<GiteaClient, "listIssues" | "listPulls">;

export interface RebuildOptions {
  repos: RepoRef[];
  botUsername: string;
  labelPrefix: string;
}

export interface RebuildReport {
  restored: { repo: string; issue: number; state: ActiveState; prStack: number[] }[];
  /** Slots freed because Gitea no longer shows the issue as active. */
  released: { repo: string; issue: number }[];
  /** Repos where several issues carry state labels; only `kept` holds the slot. */
  conflicts: { repo: string; issues: number[]; kept: number }[];
  /** Repos Gitea wouldn't answer for; their stored state is left as is. */
  failed: { repo: string; error: unknown }[];
}

export async function rebuildFromGitea(
  store: StateStore,
  client: RebuildClient,
  options: RebuildOptions,
): Promise<RebuildReport> {
  const report: RebuildReport = { restored: [], released: [], conflicts: [], failed: [] };

  // One unreadable repo must not stop the rest (or the dispatcher's startup).
  for (const repoRef of options.repos) {
    const repo = `${repoRef.owner}/${repoRef.name}`;
    try {
      await rebuildRepo(store, client, options, repoRef, report);
    } catch (error) {
      report.failed.push({ repo, error });
    }
  }

  return report;
}

async function rebuildRepo(
  store: StateStore,
  client: RebuildClient,
  options: RebuildOptions,
  repoRef: RepoRef,
  report: RebuildReport,
): Promise<void> {
  const repo = `${repoRef.owner}/${repoRef.name}`;
  // Gitea lists issues and PRs apart; PRs assigned to the bot hold slots too.
  // No label filter: Gitea's `labels` matches issues carrying *all* the given
  // labels, so asking for the three state labels at once returns nothing, and
  // every held slot was released on startup (checked on Gitea 1.27).
  const filter = { assignee: options.botUsername };
  const issues = [
    ...(await client.listIssues(repoRef, filter)),
    ...(await client.listIssues(repoRef, { ...filter, type: "pulls" })),
  ];
  // Check assignee and state labels locally; don't trust server-side filters.
  const active = issues
    .filter((issue) => (issue.assignees ?? []).some((user) => user.login === options.botUsername))
    .map((issue) => ({
      issue,
      state: stateFromLabels(
        options.labelPrefix,
        issue.labels.map((label) => label.name),
      ),
    }))
    .filter((entry): entry is typeof entry & { state: ActiveState } => entry.state !== undefined)
    .sort((a, b) => a.issue.created_at.localeCompare(b.issue.created_at));

  const kept = active[0];
  const held = store.activeIssue(repo);

  if (held !== null && held !== kept?.issue.number) {
    store.release(repo, "abandoned");
    report.released.push({ repo, issue: held });
  }
  if (kept === undefined) return;

  if (active.length > 1) {
    report.conflicts.push({
      repo,
      issues: active.map((entry) => entry.issue.number),
      kept: kept.issue.number,
    });
  }

  const pulls = await client.listPulls(repoRef, { state: "open" });
  // One open PR per issue; should an older dispatcher have left several, the oldest is the one.
  const pull = pulls
    .filter((candidate) =>
      kept.issue.pull_request !== null
        ? candidate.number === kept.issue.number
        : issueFromBranch(options.labelPrefix, candidate.head.ref) === kept.issue.number,
    )
    .sort((a, b) => a.number - b.number)[0];
  const prStack = pull === undefined ? [] : [pull.number];

  const work = store.claim(repo, kept.issue.number);
  store.updateWork(repo, kept.issue.number, {
    state: kept.state,
    prStack,
    ...(work.branch === null && pull !== undefined ? { branch: pull.head.ref } : {}),
  });
  report.restored.push({ repo, issue: kept.issue.number, state: kept.state, prStack });
}
