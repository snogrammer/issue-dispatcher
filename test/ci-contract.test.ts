import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

import { loadContract } from "../src/workspace/checks.js";

// The dispatcher runs this repo's .dispatcher/checks.yml before pushing; CI
// must run the same commands in the same order, or a green container run
// could still be red in CI (#86).

const root = path.resolve(import.meta.dirname, "..");

interface Workflow {
  jobs: Record<string, { steps?: { run?: string }[] }>;
}

describe(".dispatcher/checks.yml", () => {
  const loaded = loadContract(root);

  it("is a valid contract", () => {
    expect(loaded.kind).toBe("found");
  });

  it("matches the commands CI runs, in order", () => {
    if (loaded.kind !== "found") return;
    const workflow = parseYaml(
      readFileSync(path.join(root, ".gitea/workflows/ci.yml"), "utf8"),
    ) as Workflow;
    const ciRuns = Object.values(workflow.jobs)
      .flatMap((job) => job.steps ?? [])
      .map((step) => step.run?.trim())
      .filter((run): run is string => run !== undefined);
    const contractRuns = loaded.contract.steps.map((step) => step.run);
    const positions = contractRuns.map((run) => ciRuns.indexOf(run));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
});
