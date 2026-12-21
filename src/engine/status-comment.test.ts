import { describe, expect, it } from "vitest";

import { FakeGitea } from "../../test/helpers/fake-gitea.js";
import { STATUS_MARKER, updateStatus, type StatusState } from "./status-comment.js";

const ref = { owner: "org", name: "a" };
const NOW = new Date("2026-06-01T12:00:00Z");

function setup() {
  const gitea = new FakeGitea("bot");
  gitea.addRepo("org/a");
  gitea.addIssue("org/a", { number: 1 });
  const update = (state: StatusState, message: string) =>
    updateStatus(gitea, {
      ref,
      issue: 1,
      botLogin: "bot",
      state,
      stage: "working",
      message,
      now: NOW,
    });
  return { gitea, update };
}

describe("status comment", () => {
  it("posts once, then edits in place", async () => {
    const { gitea, update } = setup();
    const first = await update({ commentId: null, timeline: [] }, "One");
    const second = await update(first, "Two\n\nmore detail");
    expect(second.commentId).toBe(first.commentId);
    const comments = gitea.commentsOn("org/a", 1);
    expect(comments).toHaveLength(1);
    expect(comments[0]).toContain("Two\n\nmore detail");
    expect(comments[0]).toContain("`2026-06-01 12:00` Working: One");
    expect(comments[0]).toContain("`2026-06-01 12:00` Working: Two");
    expect(comments[0]).not.toContain("Working: more detail");
    expect(comments[0]).toContain(STATUS_MARKER);
  });

  it("finds its comment again by the marker after losing the id", async () => {
    const { gitea, update } = setup();
    await gitea.createComment(ref, 1, "a human's comment");
    await update({ commentId: null, timeline: [] }, "One");
    await update({ commentId: null, timeline: [] }, "Two");
    expect(gitea.commentsOn("org/a", 1)).toHaveLength(2);
  });

  it("posts a fresh one when its comment was deleted", async () => {
    const { gitea, update } = setup();
    const first = await update({ commentId: null, timeline: [] }, "One");
    gitea.comments.splice(0, gitea.comments.length);
    await update(first, "Two");
    expect(gitea.commentsOn("org/a", 1)).toHaveLength(1);
    expect(gitea.commentsOn("org/a", 1)[0]).toContain("Working: Two");
  });
});
