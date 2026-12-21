/**
 * The stale-stacktrace check (#91). The bot once spent a run fixing a
 * component that an earlier migration had already deleted: the stacktrace
 * came from an old release still erroring, and the code it pointed at was
 * gone from the default branch. Before filing a Bugsink issue for the bot,
 * intake now checks that the files in its in-app frames still exist there.
 * If none do, the issue is filed closed, with the evidence, and resolved in
 * Bugsink, without a Claude run.
 *
 * Frames carry deployment paths (`/app/server.mjs`, `/usr/src/app/pkg/x.py`,
 * `webpack:///./src/a.ts`), not repo paths, so each file is tried as a
 * series of shorter suffixes until one exists. A file counts as present if
 * any suffix exists: the check only says "stale" when it's sure.
 */

/** At most this many distinct files are checked per alert. */
const MAX_FILES = 8;
/** Longest suffix tried, in path segments. */
const MAX_SEGMENTS = 5;

/** Repo-relative paths a frame's file might be, longest first. */
export function candidatePaths(file: string): string[] {
  const clean = file
    .replace(/^[a-z]+:\/\/\/?/i, "") // webpack://, file://, app:///
    .replace(/[?#].*$/, "")
    .replace(/^(\.\/|\/)+/, "");
  const segments = clean.split("/").filter((s) => s !== "" && s !== "." && s !== "..");
  const out: string[] = [];
  for (let n = Math.min(segments.length, MAX_SEGMENTS); n >= 1; n--) {
    out.push(segments.slice(-n).join("/"));
  }
  return out;
}

export interface StaleResult {
  stale: boolean;
  /** The frame files checked, each with whether it was found. */
  checked: { file: string; found: string | undefined }[];
}

export async function checkStale(
  files: readonly string[],
  exists: (path: string) => Promise<boolean>,
): Promise<StaleResult> {
  const checked: StaleResult["checked"] = [];
  for (const file of files.slice(0, MAX_FILES)) {
    let found: string | undefined;
    for (const path of candidatePaths(file)) {
      if (await exists(path)) {
        found = path;
        break;
      }
    }
    checked.push({ file, found });
    // One live file is enough to make the alert worth a run.
    if (found !== undefined) return { stale: false, checked };
  }
  return { stale: checked.length > 0, checked };
}
