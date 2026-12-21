import type { BugsinkIssue } from "../bugsink/client.js";
import type { DeployTarget } from "../config/schema.js";
import type { WorkflowRun } from "../gitea/types.js";

/**
 * Post-merge follow-through (#87). "Merge on green" is only safe if someone
 * follows the merge into production, so for a repo with a deploy target the
 * issue isn't done when its PR merges, only once:
 *
 *   1. deploy  the deploy workflow's run for the merge commit succeeded
 *   2. health  every health URL answers 2xx
 *   3. version the version URL reports the merge commit
 *   4. errors  after a short watch, Bugsink shows no new or regressed issue
 *
 * The check runs once per poll while the issue holds its repo's slot, so
 * the next issue waits for production too. Each poll either moves on, keeps
 * waiting, or fails with the step that failed; waiting past `timeoutMin`
 * (counted from the merge) fails the step being waited on.
 */

export type FollowStep = "deploy" | "health" | "version" | "errors";

export type FollowResult =
  | { kind: "done"; notes: string[] }
  | { kind: "waiting"; step: FollowStep; detail: string }
  | {
      kind: "failed";
      step: FollowStep;
      detail: string;
      /** New Bugsink issues, for the follow-up (errors step only). */
      issues?: BugsinkIssue[];
    };

export interface FollowProbe {
  /** Workflow runs for a commit. */
  runs(sha: string): Promise<WorkflowRun[]>;
  /** GET a URL; never throws, returns status 0 when it can't connect. */
  get(url: string): Promise<{ status: number; body: string }>;
  /** Recent issues in a Bugsink project, most recently seen first. */
  bugsinkIssues?(project: string): Promise<BugsinkIssue[]>;
}

export interface FollowInput {
  target: DeployTarget;
  mergeSha: string;
  mergedAt: Date;
  now: Date;
  /** Bugsink projects mapped to this repo. */
  bugsinkProjects: string[];
  probe: FollowProbe;
}

export async function followThrough(input: FollowInput): Promise<FollowResult> {
  const { target, mergeSha, probe } = input;
  const elapsedMin = (input.now.getTime() - input.mergedAt.getTime()) / 60_000;
  const short = mergeSha.slice(0, 7);
  const wait = (step: FollowStep, detail: string): FollowResult =>
    elapsedMin >= target.timeoutMin
      ? {
          kind: "failed",
          step,
          detail: `${detail} Gave up after ${String(target.timeoutMin)} minutes.`,
        }
      : { kind: "waiting", step, detail };

  if (target.workflow !== undefined) {
    const workflow = target.workflow;
    const runs = (await probe.runs(mergeSha)).filter((run) => runMatches(run, workflow));
    if (runs.length === 0) return wait("deploy", `No \`${workflow}\` run for ${short} yet.`);
    const pending = runs.filter((run) => run.status !== "completed");
    if (pending.length > 0) {
      return wait("deploy", `\`${workflow}\` is still running for ${short}.`);
    }
    const failed = runs.find((run) => !["success", "skipped"].includes(run.conclusion ?? ""));
    if (failed !== undefined) {
      return {
        kind: "failed",
        step: "deploy",
        detail: `\`${workflow}\` ${failed.conclusion ?? "failed"} for ${short}: ${failed.html_url}`,
      };
    }
  }

  for (const url of target.healthUrls) {
    const response = await probe.get(url);
    if (response.status < 200 || response.status >= 300) {
      return wait(
        "health",
        `${url} answered ${response.status === 0 ? "nothing" : String(response.status)}.`,
      );
    }
  }

  if (target.versionUrl !== undefined) {
    const response = await probe.get(target.versionUrl);
    const live = reportedVersion(response.body, target.versionField);
    if (live === undefined || !sameCommit(live, mergeSha)) {
      return wait(
        "version",
        `${target.versionUrl} reports ${live === undefined ? "no version" : `\`${live}\``}, not ${short}.`,
      );
    }
  }

  const notes: string[] = [];
  if (input.bugsinkProjects.length > 0 && probe.bugsinkIssues !== undefined) {
    // Give new errors a chance to show up before calling it clean. The watch
    // counts from the merge, so a slow deploy shortens it rather than extending it.
    if (elapsedMin < target.errorWatchMin) {
      return {
        kind: "waiting",
        step: "errors",
        detail: `Live; watching Bugsink until ${String(target.errorWatchMin)} minutes after the merge.`,
      };
    }
    const since = input.mergedAt.toISOString();
    const issues: BugsinkIssue[] = [];
    for (const project of input.bugsinkProjects) {
      let recent: BugsinkIssue[];
      try {
        recent = await probe.bugsinkIssues(project);
      } catch (error) {
        // Monitoring being down isn't the change's fault: retry, then let it through.
        const why = error instanceof Error ? error.message : String(error);
        if (elapsedMin < target.timeoutMin) {
          return { kind: "waiting", step: "errors", detail: `Bugsink didn't answer: ${why}` };
        }
        notes.push(`Bugsink didn't answer (${why}), so new errors weren't checked.`);
        return { kind: "done", notes };
      }
      for (const issue of recent) {
        const isNew = issue.first_seen >= since;
        const regressed = issue.last_seen >= since && (issue.fixed_at?.length ?? 0) > 0;
        if (isNew || regressed) issues.push(issue);
      }
    }
    if (issues.length > 0) {
      return {
        kind: "failed",
        step: "errors",
        detail: `Bugsink has ${String(issues.length)} new or regressed issue(s) since the merge.`,
        issues,
      };
    }
    notes.push("No new Bugsink issues.");
  }
  return { kind: "done", notes };
}

/** `publish.yml` matches a run whose path is `publish.yml@refs/heads/main`. */
function runMatches(run: WorkflowRun, workflow: string): boolean {
  const name = (run.path ?? run.name ?? "").split("@")[0] ?? "";
  return name === workflow || name.endsWith(`/${workflow}`) || run.name === workflow;
}

function reportedVersion(body: string, field: string): string | undefined {
  try {
    const value = (JSON.parse(body) as Record<string, unknown>)[field];
    return typeof value === "string" && value !== "" ? value : undefined;
  } catch {
    const text = body.trim();
    return /^[0-9a-f]{7,40}$/i.test(text) ? text : undefined;
  }
}

/** Short and full SHAs of the same commit match. */
export function sameCommit(a: string, b: string): boolean {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x.length >= 7 && y.length >= 7 && (x.startsWith(y) || y.startsWith(x));
}
