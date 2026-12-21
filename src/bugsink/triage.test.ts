import { describe, expect, it } from "vitest";

import { loadConfig } from "../config/load.js";
import { classify, isValidPattern, projectTriage, signature } from "./triage.js";

const config = loadConfig({
  env: {
    GITEA_URL: "https://gitea.example.com",
    GITEA_TOKEN: "t",
    BOT_USERNAME: "bot",
    HUMAN_REVIEWER: "human",
    REPOS: "org/a",
  },
});

describe("classify", () => {
  const rules = projectTriage(config.bugsink, "1");
  const kind = (calculated_type: string, calculated_value: string) =>
    classify({ calculated_type, calculated_value }, rules);

  it("recognises common configuration and secret errors", () => {
    expect(kind("ImproperlyConfigured", "DATABASE_URL")).toBe("config");
    expect(kind("RuntimeError", "Payment service not configured")).toBe("config");
    expect(kind("KeyError", "'OPENAI_API_KEY'")).toBe("config");
    expect(kind("Error", "Missing required environment variable REDIS_URL")).toBe("config");
    expect(kind("Error", "environment variable `SENTRY_DSN` is not set")).toBe("config");
    expect(kind("AuthError", "Invalid API key provided")).toBe("config");
  });

  it("leaves ordinary bugs to the bot", () => {
    expect(kind("TypeError", "Cannot read properties of undefined (reading 'id')")).toBe("code");
    expect(kind("KeyError", "'user_id'")).toBe("code");
  });

  it("applies ignore patterns before config patterns, per project", () => {
    const own = {
      ...config.bugsink,
      triage: {
        ...config.bugsink.triage,
        projects: { "2": { configPatterns: [], ignorePatterns: ["not configured"] } },
      },
    };
    const value = { calculated_type: "Error", calculated_value: "feed not configured" };
    expect(classify(value, projectTriage(own, "2"))).toBe("ignored");
    expect(classify(value, projectTriage(own, "1"))).toBe("config");
  });

  it("falls back to the title", () => {
    expect(classify({ title: "ImproperlyConfigured: X" }, rules)).toBe("config");
  });
});

describe("signature", () => {
  it("is the same for occurrences that differ only in ids and numbers", () => {
    const a = signature({
      calculated_type: "TimeoutError",
      calculated_value: "GET /orders/123 30s",
    });
    const b = signature({
      calculated_type: "TimeoutError",
      calculated_value: "GET /orders/98 31s",
    });
    expect(a).toBe(b);
    const c = signature({ calculated_type: "TimeoutError", calculated_value: "GET /users/1 30s" });
    expect(c).not.toBe(a);
    expect(
      signature({
        calculated_type: "Error",
        calculated_value: "job 3f9a2b1c-1d2e-4f5a-8b9c-0d1e2f3a4b5c failed for 'alice'",
      }),
    ).toBe("error: job <id> failed for <s>");
  });
});

describe("pattern validation", () => {
  it("rejects patterns that don't compile", () => {
    expect(isValidPattern("^ok$")).toBe(true);
    expect(isValidPattern("(unclosed")).toBe(false);
  });
});
