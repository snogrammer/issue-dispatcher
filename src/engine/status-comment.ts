import type { GiteaClient } from "../gitea/client.js";
import type { RepoRef } from "../gitea/types.js";

/**
 * One status comment per issue, edited in place (#90). A single production
 * error used to produce half a dozen notifications (pick-up, questions, the
 * PR, "will auto-merge", "merged"), and the bot's channel got muted instead of
 * read. Now the dispatcher posts one comment when it picks an issue up and
 * edits it through every phase, with a short timeline:
 *
 *   **IssueDispatcher** · In review
 *
 *   Opened #12. It merges automatically once CI passes.
 *
 *   <details><summary>Timeline</summary> … </details>
 *
 * Editing a comment doesn't notify anyone, so anything that needs a human
 * (blocking, a stop) still gets its own comment on top of the status update.
 *
 * The comment is found again by its hidden marker, so a restart or a lost
 * database edits the same comment instead of posting a second one.
 */

export const STATUS_MARKER = "<!-- claude-dispatcher:status -->";

export type StatusGitea = Pick<GiteaClient, "createComment" | "editComment" | "listComments">;

export type Stage =
  "picked up" | "working" | "in review" | "deploying" | "blocked" | "paused" | "done" | "stopped";

export interface TimelineEntry {
  at: string;
  stage: Stage;
  text: string;
}

const MAX_TIMELINE = 30;
const MAX_ENTRY = 160;

export interface StatusState {
  commentId: number | null;
  timeline: TimelineEntry[];
}

/**
 * Post or edit the issue's status comment. Returns the comment id and the
 * timeline to remember. `message` is shown in full as the latest news; the
 * timeline keeps its first line.
 */
export async function updateStatus(
  gitea: StatusGitea,
  options: {
    ref: RepoRef;
    issue: number;
    botLogin: string;
    state: StatusState;
    stage: Stage;
    message: string;
    now: Date;
  },
): Promise<StatusState> {
  const entry: TimelineEntry = {
    at: options.now.toISOString(),
    stage: options.stage,
    text: firstLine(options.message),
  };
  const timeline = [...options.state.timeline, entry].slice(-MAX_TIMELINE);
  const body = renderStatus(options.stage, options.message, timeline);

  let commentId = options.state.commentId;
  if (commentId === null) {
    const existing = (await gitea.listComments(options.ref, options.issue)).find(
      (comment) => comment.user.login === options.botLogin && comment.body.includes(STATUS_MARKER),
    );
    commentId = existing?.id ?? null;
  }
  if (commentId !== null) {
    try {
      await gitea.editComment(options.ref, commentId, body);
      return { commentId, timeline };
    } catch {
      // Deleted by someone: post a fresh one below.
    }
  }
  const created = await gitea.createComment(options.ref, options.issue, body);
  return { commentId: created.id, timeline };
}

const HEADINGS: Record<Stage, string> = {
  "picked up": "Picked up",
  working: "Working",
  "in review": "In review",
  deploying: "Deploying",
  blocked: "Blocked",
  paused: "Paused",
  done: "Done",
  stopped: "Stopped",
};

export function renderStatus(stage: Stage, message: string, timeline: TimelineEntry[]): string {
  const lines = timeline.map(
    (entry) =>
      `- \`${entry.at.slice(0, 16).replace("T", " ")}\` ${HEADINGS[entry.stage]}: ${entry.text}`,
  );
  return [
    `**IssueDispatcher** · ${HEADINGS[stage]}`,
    message.trim(),
    `<details><summary>Timeline</summary>\n\n${lines.join("\n")}\n\n</details>`,
    STATUS_MARKER,
  ].join("\n\n");
}

function firstLine(message: string): string {
  const line = message.trim().split("\n")[0]?.trim() ?? "";
  return line.length > MAX_ENTRY ? `${line.slice(0, MAX_ENTRY - 1)}…` : line;
}
