import { describe, expect, it } from "vitest";

import { loadConfig } from "./config/load.js";
import { createLogger, makeRedactor } from "./log.js";
import { prodAccess, prodTokenValues } from "./prod-api.js";

function config() {
  const loaded = loadConfig({
    env: {
      GITEA_URL: "https://gitea.example.com",
      GITEA_TOKEN: "t",
      BOT_USERNAME: "bot",
      HUMAN_REVIEWER: "human",
      REPOS: "org/shop,org/blog",
    },
  });
  loaded.prodApi.repos["org/shop"] = {
    baseUrl: "https://shop.example.com/api",
    tokenEnv: "PROD_API_TOKEN_SHOP",
  };
  return loaded;
}

describe("prodAccess", () => {
  it("is undefined for a repo without production access", () => {
    expect(prodAccess(config(), "org/blog", {})).toBeUndefined();
  });

  it("reports a configured repo whose key isn't set", () => {
    expect(prodAccess(config(), "org/shop", {})).toEqual({
      problem: "PROD_API_TOKEN_SHOP isn't set, so the run has no production access",
    });
  });

  it("gives the run its repo's URL and key", () => {
    expect(prodAccess(config(), "org/shop", { PROD_API_TOKEN_SHOP: "shop-key-123" })).toEqual({
      access: {
        baseUrl: "https://shop.example.com/api",
        env: { PROD_API_URL: "https://shop.example.com/api", PROD_API_TOKEN: "shop-key-123" },
      },
    });
  });

  it("rejects a key variable outside the PROD_API_TOKEN_ prefix", () => {
    expect(() =>
      loadConfig({
        env: {
          GITEA_URL: "https://gitea.example.com",
          GITEA_TOKEN: "t",
          BOT_USERNAME: "bot",
          HUMAN_REVIEWER: "human",
          REPOS: "org/shop",
          CONFIG_FILE: "/config.yml",
        },
        readFile: () =>
          "prodApi:\n  repos:\n    org/shop: { baseUrl: 'https://shop.example.com', tokenEnv: GITEA_TOKEN }\n",
      }),
    ).toThrow(/PROD_API_TOKEN_/);
  });
});

describe("redacting production keys", () => {
  it("keeps every PROD_API_TOKEN_* value out of the logs", () => {
    const env = { PROD_API_TOKEN_SHOP: "shop-key-123456", PATH: "/usr/bin" };
    const lines: string[] = [];
    const log = createLogger("info", {
      write: (line) => lines.push(line),
      secrets: prodTokenValues(env),
    });
    log.info("checked production", { note: "the run used shop-key-123456 for /settings" });
    expect(lines.join("\n")).not.toContain("shop-key-123456");
    expect(lines.join("\n")).toContain("[redacted]");
    expect(makeRedactor(prodTokenValues(env))("PATH=/usr/bin")).toBe("PATH=/usr/bin");
  });
});
