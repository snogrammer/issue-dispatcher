import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { parse as parseYaml } from "yaml";
import { z } from "zod";

/**
 * A repo's check contract: `.dispatcher/checks.yml` declares the toolchain,
 * the services and the ordered commands that decide whether the code is
 * green. The repo's CI is expected to run the same commands, so a red run in
 * the dispatcher's container means the code is red, not the image (#86).
 *
 * The dispatcher runs the contract itself, instead of trusting Claude's own
 * report of the checks:
 *
 * - on the base commit, before an implement run: a red baseline is an
 *   environment problem, so the issue is blocked without spending a run;
 * - on Claude's commits, before every push (implement and fix rounds).
 *
 * A repo without a contract keeps the old behaviour: Claude runs whatever the
 * repo's CI runs and reports it.
 */

export const CONTRACT_PATH = ".dispatcher/checks.yml";

/** URL schemes in TEST_SERVICES that satisfy a declared service. */
const SERVICE_SCHEMES: Record<string, readonly string[]> = {
  postgres: ["postgres", "postgresql"],
  postgresql: ["postgres", "postgresql"],
  redis: ["redis", "rediss"],
  mysql: ["mysql", "mariadb"],
  mariadb: ["mysql", "mariadb"],
};

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export const contractSchema = z.strictObject({
  version: z.literal(1).default(1),
  /**
   * asdf pins (tool → version) for tools the repo doesn't already pin in a
   * version file; the version files win, since CI reads those too.
   */
  toolchain: z.record(z.string().min(1), z.string().min(1)).default({}),
  /** Services the checks need, each exposed to them as an environment variable. */
  services: z
    .record(
      z.string().min(1),
      z.strictObject({
        env: z.string().regex(ENV_NAME).describe("Variable that receives the service URL."),
      }),
    )
    .default({}),
  /** Extra environment for every step, e.g. CI=true. */
  env: z.record(z.string().regex(ENV_NAME), z.string()).default({}),
  steps: z
    .array(
      z.strictObject({
        name: z.string().min(1),
        run: z.string().min(1).describe("A shell command, run with sh -c in the repo root."),
        timeoutMin: z.number().positive().max(240).default(30),
      }),
    )
    .min(1),
});

export type CheckContract = z.infer<typeof contractSchema>;

export type ContractLoad =
  | { kind: "none" }
  | { kind: "invalid"; error: string }
  | { kind: "found"; contract: CheckContract };

/** Read and validate the contract in a checkout. */
export function loadContract(dir: string): ContractLoad {
  const file = path.join(dir, CONTRACT_PATH);
  if (!existsSync(file)) return { kind: "none" };
  try {
    return parseContract(readFileSync(file, "utf8"));
  } catch (error) {
    return { kind: "invalid", error: error instanceof Error ? error.message : String(error) };
  }
}

/** Validate a contract's text, from a checkout or straight from Gitea. */
export function parseContract(text: string): ContractLoad {
  try {
    const parsed = contractSchema.safeParse(parseYaml(text));
    if (!parsed.success) {
      return { kind: "invalid", error: z.prettifyError(parsed.error) };
    }
    return { kind: "found", contract: parsed.data };
  } catch (error) {
    return { kind: "invalid", error: error instanceof Error ? error.message : String(error) };
  }
}

export interface StepResult {
  name: string;
  run: string;
  ok: boolean;
  /** Exit code, or null when killed (timeout) or it couldn't start. */
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  /** The end of the combined stdout/stderr. */
  outputTail: string;
}

export type ChecksOutcome =
  | { kind: "none" }
  | { kind: "invalid"; error: string }
  | { kind: "missing-services"; services: string[] }
  | { kind: "passed"; steps: StepResult[] }
  | { kind: "failed"; steps: StepResult[]; failed: StepResult };

export interface RunContractOptions {
  /** The environment for the steps, already stripped of the dispatcher's secrets. */
  env: NodeJS.ProcessEnv;
  /** TEST_SERVICES URLs. */
  services: readonly string[];
  /** Replace the step runner (tests). */
  runStep?: StepRunner;
}

export type StepRunner = (
  run: string,
  options: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number },
) => Promise<{ exitCode: number | null; timedOut: boolean; output: string }>;

const OUTPUT_TAIL_CHARS = 8_000;

/** Run the checkout's contract, stopping at the first failing step. */
export async function runContract(
  dir: string,
  options: RunContractOptions,
): Promise<ChecksOutcome> {
  const loaded = loadContract(dir);
  if (loaded.kind !== "found") return loaded;
  const { contract } = loaded;

  const serviceEnv: Record<string, string> = {};
  const missing: string[] = [];
  for (const [name, service] of Object.entries(contract.services)) {
    const url = findService(name, options.services);
    if (url === undefined) missing.push(name);
    else serviceEnv[service.env] = url;
  }
  if (missing.length > 0) return { kind: "missing-services", services: missing };

  const env = { ...options.env, CI: "true", ...contract.env, ...serviceEnv };
  const runStep = options.runStep ?? shellStep;
  const steps: StepResult[] = [];
  for (const step of contract.steps) {
    const started = Date.now();
    const result = await runStep(step.run, {
      cwd: dir,
      env,
      timeoutMs: step.timeoutMin * 60_000,
    });
    const outcome: StepResult = {
      name: step.name,
      run: step.run,
      ok: result.exitCode === 0 && !result.timedOut,
      exitCode: result.exitCode,
      timedOut: result.timedOut,
      durationMs: Date.now() - started,
      outputTail: tail(result.output),
    };
    steps.push(outcome);
    if (!outcome.ok) return { kind: "failed", steps, failed: outcome };
  }
  return { kind: "passed", steps };
}

/** The first TEST_SERVICES URL whose scheme serves `name`. */
export function findService(name: string, urls: readonly string[]): string | undefined {
  const schemes = SERVICE_SCHEMES[name.toLowerCase()] ?? [name.toLowerCase()];
  return urls.find((url) => {
    const scheme = url.slice(0, url.indexOf(":")).toLowerCase();
    return schemes.includes(scheme);
  });
}

/** Markdown for a failed or unusable contract, for a block or status comment. */
export function describeChecks(outcome: ChecksOutcome): string {
  switch (outcome.kind) {
    case "none":
      return `No \`${CONTRACT_PATH}\` in the repo, so the checks were Claude's own.`;
    case "invalid":
      return `\`${CONTRACT_PATH}\` isn't valid:\n\n\`\`\`\n${outcome.error}\n\`\`\``;
    case "missing-services":
      return `\`${CONTRACT_PATH}\` needs ${outcome.services.map((s) => `\`${s}\``).join(", ")}, but no matching URL is in \`TEST_SERVICES\`.`;
    case "passed":
      return `\`${CONTRACT_PATH}\` passed: ${outcome.steps.map((s) => s.name).join(", ")}.`;
    case "failed": {
      const { failed } = outcome;
      const why = failed.timedOut
        ? "timed out"
        : `exited with ${failed.exitCode === null ? "no code" : String(failed.exitCode)}`;
      return `Step \`${failed.name}\` (\`${failed.run}\`) ${why}:\n\n\`\`\`\n${failed.outputTail}\n\`\`\``;
    }
  }
}

function tail(output: string): string {
  const trimmed = output.trimEnd();
  return trimmed.length > OUTPUT_TAIL_CHARS ? trimmed.slice(-OUTPUT_TAIL_CHARS) : trimmed;
}

/** `sh -c run` with combined output, killed (with its process group) on timeout. */
const shellStep: StepRunner = (run, { cwd, env, timeoutMs }) =>
  new Promise((resolve) => {
    const child = spawn("sh", ["-c", run], { cwd, env, detached: true, stdio: "pipe" });
    let output = "";
    const collect = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      // Keep memory bounded; only the tail is reported.
      if (output.length > OUTPUT_TAIL_CHARS * 4) output = output.slice(-OUTPUT_TAIL_CHARS * 2);
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ exitCode: null, timedOut, output: `${output}\n${error.message}` });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code, timedOut, output });
    });
  });
