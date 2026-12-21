import type { BugsinkClient, BugsinkProject } from "../bugsink/client.js";
import { parseRepo, type GiteaClient } from "../gitea/client.js";
import type { Repository } from "../gitea/types.js";
import { CONTRACT_PATH, parseContract, type ContractLoad } from "../workspace/checks.js";

/**
 * What the bot's tokens can see, for the Projects page (#102): every repo in
 * Gitea and every project in Bugsink. Lists are kept for a few minutes, and
 * callers asking at the same time share one lookup, because either server may
 * be slow. A failed lookup isn't kept.
 */

const KEEP_MS = 5 * 60_000;

export interface DiscoveryDeps {
  gitea: Pick<GiteaClient, "listAccessibleRepos" | "getFile">;
  /** Undefined when BUGSINK_URL or BUGSINK_API_TOKEN isn't set. */
  bugsink?: Pick<BugsinkClient, "listProjects"> | undefined;
  now?: () => number;
}

export class Discovery {
  readonly repos: (refresh?: boolean) => Promise<Repository[]>;
  /** Undefined when Bugsink isn't configured. */
  readonly bugsinkProjects: ((refresh?: boolean) => Promise<BugsinkProject[]>) | undefined;

  private readonly gitea: DiscoveryDeps["gitea"];

  constructor({ gitea, bugsink, now = Date.now }: DiscoveryDeps) {
    this.gitea = gitea;
    this.repos = cached(() => gitea.listAccessibleRepos(), now);
    this.bugsinkProjects =
      bugsink === undefined ? undefined : cached(() => bugsink.listProjects(), now);
  }

  /** The check contract on a repo's default branch. */
  async checks(repo: string): Promise<ContractLoad> {
    const text = await this.gitea.getFile(parseRepo(repo), CONTRACT_PATH);
    return text === undefined ? { kind: "none" } : parseContract(text);
  }
}

function cached<T>(load: () => Promise<T>, now: () => number): (refresh?: boolean) => Promise<T> {
  let entry: { at: number; settled: boolean; value: Promise<T> } | undefined;
  return (refresh = false) => {
    // A refresh joins a lookup that is still running rather than starting another.
    if (entry !== undefined && (!entry.settled || (!refresh && now() - entry.at < KEEP_MS))) {
      return entry.value;
    }
    const next = { at: now(), settled: false, value: load() };
    entry = next;
    next.value.then(
      () => {
        next.settled = true;
      },
      () => {
        if (entry === next) entry = undefined;
      },
    );
    return next.value;
  };
}
