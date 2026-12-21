import type { Config } from "../config/schema.js";

/**
 * Triage at intake (#89). Not every error is a bug the bot can fix:
 *
 * - config:  a missing secret or setting needs a human to set a value, not a
 *            code change. Filed once for `HUMAN_REVIEWER`, labelled
 *            `bugsink:config`, never assigned to the bot.
 * - ignored: deny-listed per project (e.g. data-quality alarms that fire
 *            several times a minute). Acknowledged and dropped.
 * - code:    everything else, filed for the bot as before.
 *
 * Separately, a burst (several Bugsink issues with one root cause) collapses
 * onto the first one's Gitea issue: same project and same signature within
 * the burst window. See `signature`.
 *
 * Patterns are case-insensitive regular expressions matched against
 * "<type>: <value>" (falling back to the title).
 */

export type TriageClass = "code" | "config" | "ignored";

/** What counts as a configuration problem unless a project says otherwise. */
export const DEFAULT_CONFIG_PATTERNS: readonly string[] = [
  "ImproperlyConfigured",
  "\\bnot configured\\b",
  "\\bmissing (?:required )?(?:env(?:ironment)? var(?:iable)?|setting|secret|credential|api key)",
  "(?:env(?:ironment)? var(?:iable)?|setting|secret) [`'\"]?[A-Z][A-Z0-9_]+[`'\"]? (?:is )?(?:not set|missing|undefined|required)",
  "KeyError: ['\"][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|DSN|URL)['\"]",
  "\\b(?:invalid|missing|expired) (?:api[ _-]?key|token|credentials)\\b",
];

export interface AlertText {
  title?: string | undefined;
  calculated_type?: string | undefined;
  calculated_value?: string | undefined;
}

export interface ProjectTriage {
  configPatterns: RegExp[];
  ignorePatterns: RegExp[];
  burstWindowMin: number;
}

/** The rules for one Bugsink project: the global ones plus the project's own. */
export function projectTriage(config: Config["bugsink"], project: string): ProjectTriage {
  const { triage } = config;
  const own = triage.projects[project];
  return {
    configPatterns: compile([...triage.configPatterns, ...(own?.configPatterns ?? [])]),
    ignorePatterns: compile([...triage.ignorePatterns, ...(own?.ignorePatterns ?? [])]),
    burstWindowMin: own?.burstWindowMin ?? triage.burstWindowMin,
  };
}

export function classify(alert: AlertText, rules: ProjectTriage): TriageClass {
  const text = alertText(alert);
  if (rules.ignorePatterns.some((pattern) => pattern.test(text))) return "ignored";
  if (rules.configPatterns.some((pattern) => pattern.test(text))) return "config";
  return "code";
}

/**
 * One root cause, one signature: the error type and message with the parts
 * that vary between occurrences (numbers, ids, hashes, quoted values) blanked.
 */
export function signature(alert: AlertText): string {
  return alertText(alert)
    .toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>")
    .replace(/\b[0-9a-f]{12,}\b/g, "<hash>")
    .replace(/\d+(?:\.\d+)?/g, "<n>")
    .replace(/(['"`])[^'"`]{0,200}\1/g, "<s>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

function alertText(alert: AlertText): string {
  const type = alert.calculated_type?.trim() ?? "";
  const value = alert.calculated_value?.trim() ?? "";
  if (type !== "" || value !== "") return value === "" ? type : `${type}: ${value}`;
  return alert.title?.trim() ?? "";
}

/** Invalid patterns are rejected by the config schema; here they're compiled once. */
function compile(patterns: readonly string[]): RegExp[] {
  return patterns.map((pattern) => new RegExp(pattern, "i"));
}

/** For the config schema: a pattern string that compiles. */
export function isValidPattern(pattern: string): boolean {
  try {
    new RegExp(pattern, "i");
    return true;
  } catch {
    return false;
  }
}
