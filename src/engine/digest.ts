import type { Config } from "../config/schema.js";
import type { GiteaClient } from "../gitea/client.js";
import { silentLogger, type Logger } from "../log.js";
import type { StateStore } from "../state/store.js";
import { renderItem, type Item } from "./questions.js";

/**
 * The daily digest (#90). Decisions Claude made on its own and follow-ups
 * that don't block the work used to open a questions issue per source issue,
 * which on a busy day meant a dozen issues for the reviewer. They now queue
 * in the store, and once a day, after `digestHourUtc`, each repo with queued
 * items gets one issue listing them, grouped by the issue they came from,
 * with the same tickable options as a questions issue. Nothing waits on it:
 * the work already went ahead with the recommended option.
 *
 * The day of the last digest is kept in settings, so a restart in the
 * afternoon doesn't post a second one.
 */

const LAST_DIGEST = "digest_last_day";

export type DigestGitea = Pick<GiteaClient, "createIssue">;

export async function postDigest(deps: {
  config: Pick<Config, "digestHourUtc" | "humanReviewer">;
  store: Pick<StateStore, "pendingDigest" | "markDigestPosted" | "getSetting" | "setSetting">;
  gitea: DigestGitea;
  now: Date;
  log?: Logger;
}): Promise<number> {
  const { config, store, gitea, now } = deps;
  const log = deps.log ?? silentLogger;
  const today = now.toISOString().slice(0, 10);
  if (now.getUTCHours() < config.digestHourUtc) return 0;
  if (store.getSetting(LAST_DIGEST) === today) return 0;

  const rows = store.pendingDigest();
  const byRepo = new Map<string, typeof rows>();
  for (const row of rows) byRepo.set(row.repo, [...(byRepo.get(row.repo) ?? []), row]);

  let posted = 0;
  for (const [repo, items] of byRepo) {
    const [owner = "", name = ""] = repo.split("/");
    const sections: string[] = [];
    let issue = -1;
    for (const row of items) {
      if (row.issue !== issue) {
        issue = row.issue;
        sections.push(`## #${String(row.issue)}: ${row.issueTitle}`);
      }
      sections.push(renderItem(JSON.parse(row.item) as Item));
    }
    const count = items.length;
    const created = await gitea.createIssue(
      { owner, name },
      {
        title: `Digest ${today}: ${String(count)} note${count === 1 ? "" : "s"} from the bot`,
        body: [
          `@${config.humanReviewer} What the bot decided or noticed in \`${repo}\` since the last digest. Nothing is waiting on these: the work went ahead with the ticked option. Tick another, or reply, if you disagree; close this when you've read it.`,
          ...sections,
        ].join("\n\n"),
        assignees: [config.humanReviewer],
      },
    );
    store.markDigestPosted(items.map((row) => row.id));
    log.info("posted digest", { repo, issue: created.number, items: count });
    posted++;
  }
  store.setSetting(LAST_DIGEST, today);
  return posted;
}
