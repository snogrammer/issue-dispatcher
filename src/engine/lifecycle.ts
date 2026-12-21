import type { ActiveState } from "../conventions.js";
import type { Report } from "../claude/report.js";
import type { CiFailure, ReviewNote } from "../claude/prompts.js";
import type { Phase } from "../config/schema.js";
import type { Issue } from "../gitea/types.js";
import type { Escalation } from "./questions.js";
import type { IssueWork, WorkPatch } from "../state/store.js";
import { describeChecks } from "../workspace/checks.js";
import type { Workspace } from "../workspace/git.js";
import type { WatchedRepo } from "./repos.js";
import type { Stage } from "./status-comment.js";

/**
 * The engine owns slots, labels, runs and failure handling. What happens
 * between runs (opening PRs, watching CI, merging, asking the human) is a
 * Lifecycle, so the PR and question features can be built and tested on
 * their own and plugged in.
 */

export interface WorkContext {
  repo: WatchedRepo;
  /** As last read from Gitea. */
  issue: Issue;
  work: IssueWork;
}

export type WorkspaceLike = Pick<
  Workspace,
  | "dir"
  | "prepare"
  | "ensureToolchain"
  | "push"
  | "isClean"
  | "commitsAhead"
  | "contract"
  | "runChecks"
>;

export interface RunDetails {
  failures?: CiFailure[];
  reviewNotes?: ReviewNote[];
  onto?: string;
  /** Human answers to Claude's blocking questions. */
  answers?: { question: string; answer: string }[];
}

/** What a lifecycle may do; implemented by the engine. */
export interface EngineActions {
  /** Move the issue to `state`: label first, then the store. */
  setState(context: WorkContext, state: ActiveState): Promise<WorkContext>;
  /** Record progress (open PR, head SHA, fix attempts) for the slot holder. */
  update(context: WorkContext, patch: WorkPatch): WorkContext;
  /**
   * Update the issue's one status comment (#90): edited in place, so a phase
   * change doesn't notify anyone. Anything a human must act on goes through
   * `block` instead, which also posts a comment that mentions them.
   */
  status(context: WorkContext, stage: Stage, message: string): Promise<void>;
  /** Mark blocked and explain why and how to continue. */
  block(context: WorkContext, reason: string): Promise<void>;
  /**
   * File a blocking question for the human reviewer and block until it's
   * answered (then the work resumes with the answer).
   */
  escalate(context: WorkContext, escalation: Escalation): Promise<void>;
  /**
   * Like `escalate`, but only once: true if the issue now waits on the
   * question, false if the same question was already answered (go on).
   */
  askOnce(context: WorkContext, escalation: Escalation): Promise<boolean>;
  /** Release the repo slot and remove state labels. */
  finish(context: WorkContext, outcome: "done" | "abandoned"): Promise<void>;
  /** The repo's workspace (only touch it while no run is going). */
  workspace(context: WorkContext): WorkspaceLike;
  /** Start a Claude run in the background. False if no capacity right now. */
  startRun(context: WorkContext, phase: Phase, details?: RunDetails): boolean;
}

export interface Lifecycle {
  /** A run of `phase` succeeded with `report`; its commits are in `workspace`. */
  afterRun(
    context: WorkContext,
    phase: Phase,
    report: Report,
    workspace: WorkspaceLike,
    actions: EngineActions,
  ): Promise<void>;
  /** Called each poll while the issue is `in-review` and no run is going. */
  inReview(context: WorkContext, actions: EngineActions): Promise<void>;
  /** Called each poll while the issue is `blocked` and no run is going. */
  blocked(context: WorkContext, actions: EngineActions): Promise<void>;
}

/**
 * Stop instead of guessing (#91). A fix ships unattended only when Claude
 * says the cause is in the code. A config, secret, data or infra cause (or
 * one it couldn't pin down) is a question for the human with Claude's
 * evidence, not a code change that makes the alarm quieter while the problem
 * stays. Likewise a change that only suppresses an error needs a stated
 * reason. Each question is asked once per issue: after the human answers,
 * the resumed run is allowed to push.
 */
async function gateRootCause(
  context: WorkContext,
  report: Report,
  actions: EngineActions,
): Promise<boolean> {
  const { category, evidence } = report.rootCause;
  const number = String(context.issue.number);
  if (category !== "code") {
    return actions.askOnce(context, {
      key: `rootcause:${number}:${category}`,
      title: `Claude thinks the root cause is ${category === "unknown" ? "unclear" : `${category}, not code`}`,
      body: [
        `Claude made a change, but says the cause of #${number} is **${category}**, so nothing was pushed: a code change could hide the problem instead of fixing it.`,
        evidence.trim() === "" ? "" : `**Evidence:** ${evidence.trim()}`,
        report.summary,
        "Fix the cause yourself and close #" +
          number +
          ", or reply here to have the change pushed anyway.",
      ]
        .filter((part) => part !== "")
        .join("\n\n"),
    });
  }
  if (report.suppression.suppresses && report.suppression.justification.trim() === "") {
    return actions.askOnce(context, {
      key: `suppression:${number}`,
      title: "Claude's change only suppresses the error",
      body: `The change silences or downgrades the error instead of fixing it, and Claude gave no reason why that's right, so nothing was pushed.\n\n${report.summary}\n\nReply here to push it anyway, or say what to do instead.`,
    });
  }
  return false;
}

/**
 * Block when a report has nothing to ship, or its checks didn't all pass
 * locally. (Reports that need a human answer
 * never get here: the engine files their questions and blocks first.)
 * Returns true if it blocked.
 */
export async function blockForReport(
  context: WorkContext,
  phase: Phase,
  report: Report,
  actions: EngineActions,
): Promise<boolean> {
  if (report.outcome === "needs_human") {
    // Its blocking questions were all filed before and already answered.
    await actions.block(
      context,
      `Claude still says it needs a human, but the questions it asked were already answered.\n\n${report.summary}`,
    );
    return true;
  }
  if (report.outcome === "no_changes" || report.branches.length === 0) {
    const what =
      phase === "implement"
        ? "Claude found nothing to change."
        : `The ${phase} round made no changes.`;
    await actions.block(context, `${what}\n\n${report.summary}`);
    return true;
  }
  if (await gateRootCause(context, report, actions)) return true;
  // CI is the last line of defence, not the first: never push work whose
  // checks failed or could not run locally (#52).
  const unmet = report.checks.filter((check) => check.result !== "passed");
  if (unmet.length > 0) {
    const lines = unmet.map(
      (check) =>
        `- \`${check.command}\`: ${check.result === "failed" ? "failed" : "not run"}${check.note ? `. ${check.note}` : ""}`,
    );
    const hint = unmet.some((check) => check.result === "not_run")
      ? "\n\nChecks that can't run usually mean a missing toolchain or service. Pin the version in the repo (`.tool-versions`, `.python-version`, `.ruby-version` or `.node-version`; the dispatcher installs it with asdf), or add it to the image (`ASDF_PRELOAD`, `EXTRA_APT_PACKAGES`). Databases and caches (Postgres, Redis) run next to the dispatcher and are listed in `TEST_SERVICES`."
      : "";
    await actions.block(
      context,
      `The ${phase} round's checks didn't pass locally, so nothing was pushed:\n\n${lines.join("\n")}${hint}\n\n${report.summary}`,
    );
    return true;
  }
  return false;
}

/**
 * Run the repo's check contract on Claude's commits before they're pushed
 * (#86). Claude's own report of its checks isn't enough when the repo says
 * exactly what green means. Blocks if the contract fails; otherwise returns
 * a note for the comment (empty when the contract passed).
 */
export async function blockForChecks(
  context: WorkContext,
  phase: Phase,
  workspace: WorkspaceLike,
  actions: EngineActions,
): Promise<{ blocked: true } | { blocked: false; note: string }> {
  const outcome = await workspace.runChecks();
  if (outcome.kind === "none") return { blocked: false, note: describeChecks(outcome) };
  if (outcome.kind === "passed") return { blocked: false, note: "" };
  await actions.block(
    context,
    `The ${phase} round's commits failed the repo's check contract, so nothing was pushed.\n\n${describeChecks(outcome)}`,
  );
  return { blocked: true };
}

/**
 * Minimal lifecycle: push what Claude committed and hand over for review,
 * without opening PRs. Useful for tests and for running without auto-merge.
 */
export const basicLifecycle: Lifecycle = {
  async afterRun(context, phase, report, workspace, actions) {
    if (await blockForReport(context, phase, report, actions)) return;
    if ((await blockForChecks(context, phase, workspace, actions)).blocked) return;
    const pushed = await workspace.push(
      context.issue.number,
      report.branches.map((branch) => branch.name),
    );
    const dirty = (await workspace.isClean()) ? "" : "\n\nNote: uncommitted changes were left out.";
    const next = await actions.setState(context, "in-review");
    await actions.status(
      next,
      "in review",
      `Finished ${phase}. Pushed ${[...pushed.keys()].map((b) => `\`${b}\``).join(", ")}.\n\n${report.summary}${dirty}`,
    );
  },
  inReview: () => Promise.resolve(),
  blocked: () => Promise.resolve(),
};
