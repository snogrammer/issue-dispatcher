import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  CONTRACT_PATH,
  describeChecks,
  findService,
  loadContract,
  runContract,
  type StepRunner,
} from "./checks.js";

function checkout(contract?: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), "checks-"));
  if (contract !== undefined) {
    mkdirSync(path.join(dir, ".dispatcher"));
    writeFileSync(path.join(dir, CONTRACT_PATH), contract);
  }
  return dir;
}

const NODE_CONTRACT = `
version: 1
services:
  postgres: { env: DATABASE_URL }
env:
  NODE_ENV: test
steps:
  - name: install
    run: pnpm install --frozen-lockfile
    timeoutMin: 10
  - name: test
    run: pnpm test
`;

describe("loadContract", () => {
  it("reports no contract when the file is missing", () => {
    expect(loadContract(checkout())).toEqual({ kind: "none" });
  });

  it("parses a contract with defaults filled in", () => {
    const loaded = loadContract(checkout(NODE_CONTRACT));
    expect(loaded).toMatchObject({
      kind: "found",
      contract: {
        version: 1,
        toolchain: {},
        services: { postgres: { env: "DATABASE_URL" } },
        env: { NODE_ENV: "test" },
        steps: [
          { name: "install", run: "pnpm install --frozen-lockfile", timeoutMin: 10 },
          { name: "test", run: "pnpm test", timeoutMin: 30 },
        ],
      },
    });
  });

  it("rejects a contract without steps or with unknown keys", () => {
    expect(loadContract(checkout("steps: []\n")).kind).toBe("invalid");
    expect(loadContract(checkout("steps:\n  - name: a\n    run: b\n    when: x\n")).kind).toBe(
      "invalid",
    );
    expect(loadContract(checkout("steps: [unclosed\n")).kind).toBe("invalid");
  });
});

describe("findService", () => {
  const urls = ["postgres://db:5432/test", "redis://cache:6379/0"];
  it("matches services to TEST_SERVICES by URL scheme", () => {
    expect(findService("postgres", urls)).toBe("postgres://db:5432/test");
    expect(findService("postgresql", urls)).toBe("postgres://db:5432/test");
    expect(findService("redis", urls)).toBe("redis://cache:6379/0");
    expect(findService("mysql", urls)).toBeUndefined();
  });
});

describe("runContract", () => {
  function recorder(results: Record<string, number | "timeout">) {
    const calls: { run: string; env: NodeJS.ProcessEnv; timeoutMs: number }[] = [];
    const runStep: StepRunner = (run, { env, timeoutMs }) => {
      calls.push({ run, env, timeoutMs });
      const result = results[run] ?? 0;
      return Promise.resolve(
        result === "timeout"
          ? { exitCode: null, timedOut: true, output: "still running" }
          : { exitCode: result, timedOut: false, output: `ran ${run}` },
      );
    };
    return { calls, runStep };
  }

  it("runs every step in order with the service URLs and contract env", async () => {
    const { calls, runStep } = recorder({});
    const outcome = await runContract(checkout(NODE_CONTRACT), {
      env: { PATH: "/bin" },
      services: ["postgres://db/test"],
      runStep,
    });
    expect(outcome.kind).toBe("passed");
    expect(calls.map((call) => call.run)).toEqual(["pnpm install --frozen-lockfile", "pnpm test"]);
    expect(calls[0]?.env).toMatchObject({
      PATH: "/bin",
      CI: "true",
      NODE_ENV: "test",
      DATABASE_URL: "postgres://db/test",
    });
    expect(calls[0]?.timeoutMs).toBe(10 * 60_000);
  });

  it("stops at the first failing step", async () => {
    const { calls, runStep } = recorder({ "pnpm install --frozen-lockfile": 1 });
    const outcome = await runContract(checkout(NODE_CONTRACT), {
      env: {},
      services: ["postgres://db/test"],
      runStep,
    });
    expect(outcome).toMatchObject({ kind: "failed", failed: { name: "install", exitCode: 1 } });
    expect(calls).toHaveLength(1);
    expect(describeChecks(outcome)).toContain(
      "Step `install` (`pnpm install --frozen-lockfile`) exited with 1",
    );
  });

  it("reports a timed-out step", async () => {
    const { runStep } = recorder({ "pnpm test": "timeout" });
    const outcome = await runContract(checkout(NODE_CONTRACT), {
      env: {},
      services: ["postgres://db/test"],
      runStep,
    });
    expect(describeChecks(outcome)).toContain("Step `test` (`pnpm test`) timed out");
  });

  it("refuses to run when a declared service isn't available", async () => {
    const { calls, runStep } = recorder({});
    const outcome = await runContract(checkout(NODE_CONTRACT), { env: {}, services: [], runStep });
    expect(outcome).toEqual({ kind: "missing-services", services: ["postgres"] });
    expect(calls).toHaveLength(0);
  });

  it("runs real shell steps and captures their output", async () => {
    const dir = checkout(
      "steps:\n  - name: ok\n    run: echo hello\n  - name: bad\n    run: 'echo boom >&2; exit 3'\n",
    );
    const outcome = await runContract(dir, { env: { PATH: process.env.PATH }, services: [] });
    expect(outcome).toMatchObject({
      kind: "failed",
      failed: { name: "bad", exitCode: 3, outputTail: "boom" },
    });
  });

  it("returns none without a contract", async () => {
    expect(await runContract(checkout(), { env: {}, services: [] })).toEqual({ kind: "none" });
  });
});
