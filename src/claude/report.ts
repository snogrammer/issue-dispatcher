import { z } from "zod";

import { issueFromBranch } from "../conventions.js";

/**
 * The structured report every Claude run ends with. It is passed to the CLI
 * as `--json-schema`, so Claude must produce it as its final answer, and it is
 * validated again here before the dispatcher acts on it (pushing branches,
 * opening PRs, filing questions).
 */

/** Root-cause categories a report can state (#91). Only "code" ships without a human. */
export const ROOT_CAUSES = ["code", "config", "secret", "data", "infra", "unknown"] as const;
export type RootCause = (typeof ROOT_CAUSES)[number];

export const reportSchema = z.strictObject({
  outcome: z
    .enum(["completed", "no_changes", "needs_human"])
    .describe(
      "completed: the work for this phase is committed. no_changes: nothing needed changing. needs_human: you cannot proceed safely without an answer (list it in followups with blocking: true).",
    ),
  summary: z
    .string()
    .min(1)
    .describe("What you did and why, in a few sentences of Markdown. Used in PR descriptions."),
  branches: z
    .array(
      z.strictObject({
        name: z.string().min(1).describe("Local branch holding the commits."),
        title: z.string().min(1).describe("PR title for this branch."),
        body: z.string().describe("PR description for this branch (Markdown)."),
      }),
    )
    .max(1)
    .describe(
      "The branch with your commits: exactly one when the outcome is completed, none otherwise. Work too large for one PR goes under followups, to be done after this PR merges.",
    ),
  decisions: z
    .array(
      z.strictObject({
        question: z.string().min(1),
        chosen: z.string().min(1).describe("The option you went with."),
        alternatives: z.array(z.string()),
        rationale: z.string(),
        needsConfirmation: z
          .boolean()
          .describe("true if a human should confirm this choice after the fact."),
      }),
    )
    .describe("Open questions you resolved yourself by taking the recommended option."),
  followups: z
    .array(
      z.strictObject({
        title: z.string().min(1),
        body: z.string(),
        blocking: z
          .boolean()
          .describe("true only if the work cannot continue until a human answers."),
        options: z
          .array(z.string().min(1))
          .describe(
            "For a question: the answers a human can tick, your recommendation first. Empty for follow-up work.",
          ),
      }),
    )
    .describe(
      "Questions or follow-up work for a human, collected in one questions issue per issue you work on.",
    ),
  rootCause: z
    .strictObject({
      category: z
        .enum(ROOT_CAUSES)
        .describe(
          "Where the problem really lies: code (a bug a code change fixes), config (a setting), secret (a missing or wrong credential), data (bad or unexpected records), infra (hosting, network, a dependency being down), unknown (you couldn't tell).",
        ),
      evidence: z
        .string()
        .describe(
          "What showed you the cause: the line, log, record or setting. Empty for code if obvious.",
        ),
    })
    .describe(
      "The root cause. Anything but code is raised as a blocking question for the human instead of being pushed.",
    ),
  suppression: z
    .strictObject({
      suppresses: z
        .boolean()
        .describe(
          "True if the change only silences, catches and ignores, or downgrades an error (log level, Sentry/Bugsink filter, broad try/catch) instead of fixing its cause.",
        ),
      justification: z
        .string()
        .describe(
          "Why suppressing is right here. Required when suppresses is true; empty otherwise.",
        ),
    })
    .describe("Whether the change hides an error rather than fixing it."),
  productionCheck: z
    .strictObject({
      verified: z
        .boolean()
        .describe("True if you checked production state through the read-only production API."),
      what: z
        .string()
        .describe(
          "What you checked and found, or, if you couldn't check, what you assumed about production. Empty if production didn't matter.",
        ),
    })
    .describe("Whether the change was verified against production."),
  checks: z
    .array(
      z.strictObject({
        command: z.string().min(1).describe("The command as you ran it, e.g. `uv run pytest`."),
        result: z
          .enum(["passed", "failed", "not_run"])
          .describe("The result of its last run, after your final commit."),
        note: z.string().describe("Why it failed or could not run; empty if it passed."),
      }),
    )
    .describe(
      "Every check the repo's CI runs (tests, linters, type checks, builds), run locally on your final commit. Empty only if the repo has no checks at all. The dispatcher does not push unless every check passed.",
    ),
});

export type Report = z.infer<typeof reportSchema>;

/**
 * JSON Schema for `claude --json-schema`. The CLI's validator rejects the
 * draft 2020-12 `$schema` zod emits by default ("no schema with key or ref"),
 * so emit draft-07 and drop the `$schema` key.
 */
export function reportJsonSchema(): string {
  const schema: Record<string, unknown> = z.toJSONSchema(reportSchema, { target: "draft-7" });
  return JSON.stringify({ ...schema, $schema: undefined });
}

export type ReportCheck = { ok: true; report: Report } | { ok: false; error: string };

/**
 * Validate a run's structured output. Beyond the schema, every branch must
 * belong to the issue being worked on, so a confused or manipulated run can
 * never get the dispatcher to push to `main` or another issue's branch.
 */
export function checkReport(output: unknown, prefix: string, issue: number): ReportCheck {
  const parsed = reportSchema.safeParse(output);
  if (!parsed.success) {
    return { ok: false, error: `invalid report: ${z.prettifyError(parsed.error)}` };
  }
  const foreign = parsed.data.branches
    .map((branch) => branch.name)
    .filter((name) => issueFromBranch(prefix, name) !== issue);
  if (foreign.length > 0) {
    return {
      ok: false,
      error: `report lists branches outside ${prefix}/${String(issue)}-*: ${foreign.join(", ")}`,
    };
  }
  const report = parsed.data;
  if (report.outcome === "completed" && report.branches.length === 0) {
    return { ok: false, error: "report says completed but lists no branches" };
  }
  if (report.outcome === "needs_human" && !report.followups.some((f) => f.blocking)) {
    return { ok: false, error: "report says needs_human but has no blocking followup" };
  }
  return { ok: true, report };
}
