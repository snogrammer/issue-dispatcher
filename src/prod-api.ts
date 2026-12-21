import type { Config } from "./config/schema.js";

/**
 * Read-only production access for verification (#88). A repo can name its
 * own production API and a scoped, read-only key, so Claude can check
 * production state (is a setting configured, does a record exist) instead of
 * inferring it.
 *
 * The key itself never sits in config, the workspace, the prompt or a PR:
 * config names an environment variable, which must start with
 * PROD_API_TOKEN_. That fixed prefix is what keeps it contained:
 *
 * - every such value is redacted from logs, the dashboard and everything the
 *   dispatcher writes to Gitea, from startup on;
 * - every such variable is stripped from child processes (Claude runs and
 *   check contracts), and a run gets only its own repo's key, as
 *   PROD_API_TOKEN.
 */

export const PROD_TOKEN_PREFIX = "PROD_API_TOKEN_";

export interface ProdAccess {
  baseUrl: string;
  /** For the run's environment: PROD_API_URL and PROD_API_TOKEN. */
  env: Record<string, string>;
}

/** Every value held in a PROD_API_TOKEN_* variable, for redaction. */
export function prodTokenValues(env: NodeJS.ProcessEnv): string[] {
  return Object.entries(env)
    .filter(([name, value]) => name.startsWith(PROD_TOKEN_PREFIX) && value !== undefined)
    .map(([, value]) => value ?? "");
}

export function isProdTokenVar(name: string): boolean {
  return name.startsWith(PROD_TOKEN_PREFIX);
}

/**
 * The production access configured for a repo, if its key is set. A repo
 * configured without its key is reported as a problem, so the dispatcher can
 * log it and the run goes ahead without access.
 */
export function prodAccess(
  config: Config,
  repo: string,
  env: NodeJS.ProcessEnv,
): { access: ProdAccess } | { problem: string } | undefined {
  const entry = config.prodApi.repos[repo];
  if (entry === undefined) return undefined;
  const token = env[entry.tokenEnv];
  if (token === undefined || token === "") {
    return { problem: `${entry.tokenEnv} isn't set, so the run has no production access` };
  }
  return {
    access: {
      baseUrl: entry.baseUrl,
      env: { PROD_API_URL: entry.baseUrl, PROD_API_TOKEN: token },
    },
  };
}
