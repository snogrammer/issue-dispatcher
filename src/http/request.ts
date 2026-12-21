import type { IncomingMessage } from "node:http";

import type { DashboardAuth } from "./auth.js";

/** What the /api handlers share: replies, errors with a status code, body parsing and the write check. */

export interface Reply {
  code: number;
  body: unknown;
  headers?: Record<string, string>;
}

export class HttpError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

const MAX_BODY_BYTES = 64 * 1024;

export function requireWrite(deps: { auth: DashboardAuth }, request: IncomingMessage): void {
  const result = deps.auth.authorizeWrite(request);
  if (!result.ok) throw new HttpError(result.code, result.error);
}

export function ok(body: unknown, headers?: Record<string, string>): Reply {
  return headers === undefined ? { code: 200, body } : { code: 200, body, headers };
}

export async function readJson(request: IncomingMessage): Promise<unknown> {
  const type = request.headers["content-type"] ?? "";
  if (!type.startsWith("application/json")) throw new HttpError(415, "send application/json");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, "request body too large");
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
}

/** An optional list of strings from a request body. */
export function stringList(value: unknown): string[] {
  if (value === undefined) return [];
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) return value;
  throw new HttpError(400, "reset must be a list of keys");
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
