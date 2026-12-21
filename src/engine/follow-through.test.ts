import { describe, expect, it } from "vitest";

import { A, cycle, report, REVIEWER, setup } from "../../test/helpers/engine-fakes.js";
import type { BugsinkIssue } from "../bugsink/client.js";
import { deployTarget } from "../config/schema.js";
import type { WorkflowRun } from "../gitea/types.js";
import { followThrough, sameCommit, type FollowProbe } from "./follow-through.js";
import { prLifecycle } from "./pr-lifecycle.js";

const SHA = "abcdef1234567890";
const MERGED = new Date("2026-06-01T00:00:00Z");
const TARGET = deployTarget.parse({
  workflow: "publish.yml",
  healthUrls: ["https://app.example.com/healthz"],
  versionUrl: "https://app.example.com/version",
  errorWatchMin: 5,
});

function run(status: WorkflowRun["status"], conclusion: string | null = null): WorkflowRun {
  return {
    id: 1,
    status,
    conclusion,
    event: "workflow_run",
    head_branch: "main",
    head_sha: SHA,
    html_url: "https://gitea.example.com/runs/1",
    path: "publish.yml@refs/heads/main",
    started_at: null,
    completed_at: null,
  };
}

function bugsinkIssue(firstSeen: string, extra: Partial<BugsinkIssue> = {}): BugsinkIssue {
  return {
    id: "b1",
    friendly_id: "APP-1",
    first_seen: firstSeen,
    last_seen: firstSeen,
    calculated_type: "TypeError",
    calculated_value: "x is undefined",
    ...extra,
  };
}

function probe(overrides: Partial<FollowProbe> = {}): FollowProbe {
  return {
    runs: () => Promise.resolve([run("completed", "success")]),
    get: (url) =>
      Promise.resolve(
        url.endsWith("/version")
          ? { status: 200, body: JSON.stringify({ commit: SHA }) }
          : { status: 200, body: "ok" },
      ),
    bugsinkIssues: () => Promise.resolve([]),
    ...overrides,
  };
}

function at(minutes: number) {
  return new Date(MERGED.getTime() + minutes * 60_000);
}

async function check(minutes: number, p: FollowProbe, projects = ["5"]) {
  return followThrough({
    target: TARGET,
    mergeSha: SHA,
    mergedAt: MERGED,
    now: at(minutes),
    bugsinkProjects: projects,
    probe: p,
  });
}

describe("followThrough", () => {
  it("waits for the deploy workflow, then fails it after the timeout", async () => {
    const pending = probe({ runs: () => Promise.resolve([run("in_progress")]) });
    expect(await check(3, pending)).toMatchObject({ kind: "waiting", step: "deploy" });
    expect(await check(31, pending)).toMatchObject({ kind: "failed", step: "deploy" });
    const none = probe({ runs: () => Promise.resolve([]) });
    expect(await check(3, none)).toMatchObject({ kind: "waiting", step: "deploy" });
  });

  it("fails at once when the deploy workflow fails", async () => {
    const failed = probe({ runs: () => Promise.resolve([run("completed", "failure")]) });
    expect(await check(3, failed)).toMatchObject({
      kind: "failed",
      step: "deploy",
      detail: expect.stringContaining("`publish.yml` failure") as unknown,
    });
  });

  it("ignores other workflows' runs on the same commit", async () => {
    const ci = { ...run("completed", "failure"), path: "ci.yml@refs/heads/main" };
    const runs = probe({ runs: () => Promise.resolve([ci, run("completed", "success")]) });
    expect((await check(6, runs)).kind).toBe("done");
  });

  it("fails a health check that never comes back", async () => {
    const down = probe({ get: () => Promise.resolve({ status: 502, body: "" }) });
    expect(await check(3, down)).toMatchObject({ kind: "waiting", step: "health" });
    expect(await check(30, down)).toMatchObject({
      kind: "failed",
      step: "health",
      detail: expect.stringContaining("answered 502") as unknown,
    });
  });

  it("fails when the live version never reports the merge commit", async () => {
    const stale = probe({
      get: (url) =>
        Promise.resolve(
          url.endsWith("/version")
            ? { status: 200, body: JSON.stringify({ commit: "0123456789" }) }
            : { status: 200, body: "" },
        ),
    });
    expect(await check(3, stale)).toMatchObject({ kind: "waiting", step: "version" });
    expect(await check(45, stale)).toMatchObject({
      kind: "failed",
      step: "version",
      detail: expect.stringContaining("reports `0123456789`, not abcdef1") as unknown,
    });
  });

  it("watches Bugsink before calling it done", async () => {
    expect(await check(2, probe())).toMatchObject({ kind: "waiting", step: "errors" });
    expect(await check(6, probe())).toEqual({ kind: "done", notes: ["No new Bugsink issues."] });
  });

  it("fails on new or regressed Bugsink issues, not on old ones still firing", async () => {
    const issues = [
      bugsinkIssue("2026-06-01T00:03:00Z"),
      bugsinkIssue("2026-05-01T00:00:00Z", { id: "old", last_seen: "2026-06-01T00:04:00Z" }),
      bugsinkIssue("2026-05-01T00:00:00Z", {
        id: "back",
        last_seen: "2026-06-01T00:04:00Z",
        fixed_at: ["app@123"],
      }),
    ];
    const result = await check(6, probe({ bugsinkIssues: () => Promise.resolve(issues) }));
    expect(result).toMatchObject({ kind: "failed", step: "errors" });
    expect(result.kind === "failed" ? result.issues?.map((i) => i.id) : []).toEqual(["b1", "back"]);
  });

  it("retries an unreachable Bugsink, then lets the deploy through with a note", async () => {
    const down = probe({ bugsinkIssues: () => Promise.reject(new Error("timed out")) });
    expect(await check(6, down)).toMatchObject({ kind: "waiting", step: "errors" });
    expect(await check(31, down)).toEqual({
      kind: "done",
      notes: ["Bugsink didn't answer (timed out), so new errors weren't checked."],
    });
  });

  it("skips the Bugsink watch when the repo has no Bugsink project", async () => {
    expect(await check(0, probe(), [])).toEqual({ kind: "done", notes: [] });
  });

  it("compares short and full SHAs", () => {
    expect(sameCommit("abcdef1", SHA)).toBe(true);
    expect(sameCommit(SHA, "abcdef1")).toBe(true);
    expect(sameCommit("abc", SHA)).toBe(false);
    expect(sameCommit("1234567", SHA)).toBe(false);
  });
});

describe("post-merge follow-through in the PR lifecycle", () => {
  function withDeploy() {
    const responses = new Map<string, { status: number; body: string }>();
    const fakeFetch = ((url: string) => {
      const response = responses.get(url) ?? { status: 503, body: "" };
      return Promise.resolve(new Response(response.body, { status: response.status }));
    }) as typeof fetch;
    const fixture = setup({ REPOS: A, BUGSINK_PROJECTS: `5=${A}` }, (deps) =>
      prLifecycle({
        ...deps,
        fetch: fakeFetch,
        bugsink: { recentIssues: () => Promise.resolve([]) },
      }),
    );
    fixture.config.deploy.repos[A] = deployTarget.parse({
      workflow: "publish.yml",
      healthUrls: ["https://app.example.com/healthz"],
      versionUrl: "https://app.example.com/version",
      errorWatchMin: 0,
    });
    fixture.gitea.addIssue(A, { number: 1, title: "Add login" });
    return { ...fixture, responses };
  }

  it("keeps the issue open until the merge is live, then closes it", async () => {
    const fixture = withDeploy();
    const { gitea, engine, runner, store, clock, responses } = fixture;
    runner.script({ report: report(1) });
    await cycle(engine);
    expect(gitea.pull(A, 2).body).toContain("For #1, which closes once the deploy is verified");
    expect(gitea.pull(A, 2).body).not.toContain("Closes #1");

    gitea.setStatus("sha-1", "success");
    await cycle(engine);
    expect(gitea.merges).toHaveLength(1);
    expect(store.getWork(A, 1)).toMatchObject({
      state: "in-review",
      mergedSha: "merge-2-0000000",
    });
    expect(gitea.issue(A, 1).state).toBe("open");
    expect(gitea.commentsOn(A, 1).at(-1)).toContain("Following it to production");

    // A human closing the issue meanwhile doesn't stop the follow-through.
    gitea.issue(A, 1).state = "closed";
    gitea.addRun(A, "merge-2-0000000", "completed", "success", "publish.yml@refs/heads/main");
    responses.set("https://app.example.com/healthz", { status: 200, body: "ok" });
    responses.set("https://app.example.com/version", {
      status: 200,
      body: JSON.stringify({ commit: "merge-2" }),
    });
    clock.now = new Date(clock.now.getTime() + 60_000);
    await cycle(engine);
    expect(store.getWork(A, 1)?.state).toBe("done");
    expect(gitea.commentsOn(A, 1).at(-1)).toContain("verified merge-2 in production. Done.");
  });

  it("blocks and files a ticket for the human when the deploy fails", async () => {
    const fixture = withDeploy();
    const { gitea, engine, runner, store } = fixture;
    runner.script({ report: report(1) });
    await cycle(engine);
    gitea.setStatus("sha-1", "success");
    await cycle(engine);
    gitea.addRun(A, "merge-2-0000000", "completed", "failure", "publish.yml@refs/heads/main");
    await cycle(engine);

    expect(store.getWork(A, 1)?.state).toBe("blocked");
    const ticket = gitea.filedIssues(A).at(-1);
    expect(ticket?.title).toBe("Deploy of #2 (merge-2) failed the deploy");
    expect(ticket?.assignees?.map((user) => user.login)).toEqual([REVIEWER]);
    expect(gitea.issue(A, 1).state).toBe("open");
  });

  it("closes on merge as before for repos without a deploy target", async () => {
    const fixture = setup({ REPOS: A }, (deps) => prLifecycle(deps));
    fixture.gitea.addIssue(A, { number: 1 });
    fixture.runner.script({ report: report(1) });
    await cycle(fixture.engine);
    fixture.gitea.setStatus("sha-1", "success");
    await cycle(fixture.engine);
    expect(fixture.store.getWork(A, 1)?.state).toBe("done");
    expect(fixture.gitea.commentsOn(A, 1).at(-1)).toContain("Merged #2. Done.");
  });
});
