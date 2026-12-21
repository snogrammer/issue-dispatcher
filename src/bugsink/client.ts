import { apiPath as p } from "../gitea/http.js";

/**
 * The few Bugsink API calls the dispatcher makes (canonical API v0, Bugsink
 * 2.6+): list projects, resolve, mute and comment on an issue, and read its latest
 * stacktrace for the Gitea issue body. No retries: the intake and the resolve
 * sweep decide what a failure means (a resolve is retried next poll).
 */

export class BugsinkError extends Error {
  override name = "BugsinkError";

  constructor(
    readonly method: string,
    readonly path: string,
    readonly status: number | undefined,
    readonly detail: string,
  ) {
    super(
      `Bugsink ${method} ${path} failed${status === undefined ? "" : ` (${String(status)})`}: ${detail}`,
    );
  }
}

export interface BugsinkOptions {
  /** Instance root, e.g. https://bugsink.example.com. */
  baseUrl: string;
  token: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

interface Frame {
  filename?: string | null;
  abs_path?: string | null;
  in_app?: boolean | null;
}

/** The distinct files of a Sentry-format event's in-app frames, innermost first. */
export function inAppFiles(data: unknown): string[] {
  const exception = (data as { exception?: unknown } | null | undefined)?.exception;
  const values = Array.isArray(exception)
    ? exception
    : ((exception as { values?: unknown } | undefined)?.values ?? []);
  const files: string[] = [];
  for (const value of Array.isArray(values) ? values : []) {
    const frames = (value as { stacktrace?: { frames?: Frame[] } }).stacktrace?.frames ?? [];
    for (const frame of [...frames].reverse()) {
      const file = frame.filename ?? frame.abs_path;
      if (frame.in_app !== true || typeof file !== "string" || file === "") continue;
      if (/node_modules|site-packages|dist-packages|^node:|^<|^internal\//.test(file)) continue;
      if (!files.includes(file)) files.push(file);
    }
  }
  return files;
}

const MAX_PROJECT_PAGES = 20;

interface EventList {
  results: { id: string }[];
}

/** A project, without the rest of what the API returns (its DSN among it). */
export interface BugsinkProject {
  id: number;
  name: string;
  slug: string;
}

/** An issue as Bugsink's API lists it; only the fields the dispatcher reads. */
export interface BugsinkIssue {
  id: string;
  friendly_id?: string;
  first_seen: string;
  last_seen: string;
  calculated_type?: string;
  calculated_value?: string;
  digested_event_count?: number;
  /** Releases the issue was marked fixed in; non-empty for a regression. */
  fixed_at?: string[];
}

export class BugsinkClient {
  private readonly apiRoot: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: BugsinkOptions) {
    this.apiRoot = `${options.baseUrl.replace(/\/+$/, "")}/api/canonical/0`;
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  async resolve(issueId: string): Promise<void> {
    await this.send("POST", p`/issues/${issueId}/resolve/`);
  }

  async mute(issueId: string): Promise<void> {
    await this.send("POST", p`/issues/${issueId}/mute/`);
  }

  async comment(issueId: string, comment: string): Promise<void> {
    await this.send("POST", "/issue-comments/", { issue: issueId, comment });
  }

  /** Every project the token can see. */
  async listProjects(): Promise<BugsinkProject[]> {
    const projects: BugsinkProject[] = [];
    let path: string | undefined = "/projects/";
    for (let page = 0; path !== undefined && page < MAX_PROJECT_PAGES; page++) {
      const body = JSON.parse(await this.send("GET", path)) as {
        next: string | null;
        results: BugsinkProject[];
      };
      projects.push(...body.results.map(({ id, name, slug }) => ({ id, name, slug })));
      // Only the cursor is taken from `next`: its host may be an internal one.
      path =
        body.next === null ? undefined : `/projects/${new URL(body.next, this.apiRoot).search}`;
    }
    return projects;
  }

  /** A project's issues, most recently seen first (the first page). */
  async recentIssues(projectId: string): Promise<BugsinkIssue[]> {
    const query = new URLSearchParams({ project: projectId, order: "desc", sort: "last_seen" });
    const page = JSON.parse(await this.send("GET", `/issues/?${query.toString()}`)) as {
      results: BugsinkIssue[];
    };
    return page.results;
  }

  /** The newest event's stacktrace as Markdown, or undefined if the issue has no events. */
  async latestStacktrace(issueId: string): Promise<string | undefined> {
    const latest = await this.latestEvent(issueId);
    if (latest === undefined) return undefined;
    return this.send("GET", p`/events/${latest.id}/stacktrace/`);
  }

  /**
   * The files of the newest event's in-app stack frames (#91), or undefined
   * if the issue has no events.
   */
  async latestInAppFiles(issueId: string): Promise<string[] | undefined> {
    const latest = await this.latestEvent(issueId);
    if (latest === undefined) return undefined;
    const event = JSON.parse(await this.send("GET", p`/events/${latest.id}/`)) as {
      data?: unknown;
    };
    return inAppFiles(event.data);
  }

  private async latestEvent(issueId: string): Promise<{ id: string } | undefined> {
    const events = JSON.parse(
      await this.send(
        "GET",
        `/events/?${new URLSearchParams({ issue: issueId, order: "desc" }).toString()}`,
      ),
    ) as EventList;
    return events.results[0];
  }

  private async send(method: string, path: string, body?: unknown): Promise<string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.options.token}`,
      "User-Agent": "claude-dispatcher",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let response: Response;
    try {
      response = await this.fetchImpl(this.apiRoot + path, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new BugsinkError(
        method,
        path,
        undefined,
        error instanceof Error ? error.message : String(error),
      );
    }
    const text = await response.text();
    if (!response.ok) {
      throw new BugsinkError(
        method,
        path,
        response.status,
        text.slice(0, 200) || response.statusText,
      );
    }
    return text;
  }
}
