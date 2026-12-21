import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { A, B, cycle, setup } from "../test/helpers/engine-fakes.js";
import { childEnv } from "./claude/runner.js";
import { createLogger, makeRedactor, SecretValues } from "./log.js";
import { prodAccess } from "./prod-api.js";
import { PROD_API_SECRET, SecretStore } from "./secrets.js";
import { StateStore } from "./state/store.js";

const KEY = randomBytes(32).toString("base64");
const OTHER_KEY = randomBytes(32).toString("base64");
const VALUE = "shop-key-123456";
const URL_ = "https://shop.example.com/api";
const NAME = PROD_API_SECRET;

function open(key: string | undefined = KEY, store = StateStore.inMemory()) {
  const values = new SecretValues();
  const lines: string[] = [];
  const log = createLogger("debug", { write: (line) => lines.push(line), secrets: values });
  return { store, values, lines, log, secrets: new SecretStore({ store, key, values, log }) };
}

describe("SecretStore", () => {
  it("stores a secret encrypted, and reads it back after a restart", () => {
    const { store, secrets } = open();
    secrets.set(A, NAME, VALUE, URL_);
    const [row] = store.listSecrets();
    expect(row?.ciphertext.includes(VALUE)).toBe(false);
    expect(JSON.stringify(row)).not.toContain(VALUE);

    const restarted = open(KEY, store);
    expect(restarted.secrets.lookup(A, NAME, URL_)).toEqual({ value: VALUE });
    // Readable again, so redacted again.
    expect(makeRedactor(restarted.values)(`used ${VALUE}`)).toBe("used [redacted]");
  });

  it("never encrypts the same value the same way twice", () => {
    const { store, secrets } = open();
    secrets.set(A, NAME, VALUE, URL_);
    const first = store.getSecret(A, NAME);
    secrets.set(A, NAME, VALUE, URL_);
    const second = store.getSecret(A, NAME);
    expect(second?.iv.equals(first?.iv ?? Buffer.alloc(0))).toBe(false);
    expect(second?.ciphertext.equals(first?.ciphertext ?? Buffer.alloc(0))).toBe(false);
  });

  it("refuses a row that was edited, moved to another repo or given another origin", () => {
    const { store, secrets } = open();
    secrets.set(A, NAME, VALUE, URL_);
    const row = store.getSecret(A, NAME);
    if (row === undefined) throw new Error("not stored");

    store.saveSecret({ ...row, repo: B });
    expect(secrets.lookup(B, NAME, URL_)).toHaveProperty("problem");
    store.saveSecret({ ...row, origin: "https://evil.example.com" });
    expect(secrets.lookup(A, NAME, "https://evil.example.com/")).toHaveProperty("problem");
    const ciphertext = Buffer.from(row.ciphertext);
    ciphertext[0] = (ciphertext[0] ?? 0) ^ 1;
    store.saveSecret({ ...row, ciphertext });
    expect(secrets.lookup(A, NAME, URL_)).toHaveProperty("problem");
    expect(secrets.status(A, NAME, URL_)).toMatchObject({ set: true });
    expect(open(KEY, store).lines.join()).toContain("can't be decrypted");
  });

  it("only hands a secret out for the origin it was entered for", () => {
    const { secrets } = open();
    secrets.set(A, NAME, VALUE, URL_);
    expect(secrets.lookup(A, NAME, "https://shop.example.com/v2")).toEqual({ value: VALUE });
    expect(secrets.lookup(A, NAME, "https://evil.example.com/api")).toEqual({
      problem: "the stored token is for https://shop.example.com; enter it again to use it here",
    });
  });

  it("stays off without a key, and with a malformed one", () => {
    const none = new SecretStore({
      store: StateStore.inMemory(),
      key: undefined,
      values: new SecretValues(),
    });
    expect(none.state).toBe("no-key");
    expect(() => {
      none.set(A, NAME, VALUE, URL_);
    }).toThrow(/CONFIG_ENCRYPTION_KEY/);

    for (const bad of ["too-short", "not base64!", randomBytes(16).toString("base64")]) {
      const { secrets, lines } = open(bad);
      expect(secrets.state).toBe("invalid-key");
      expect(lines.join()).toContain("32 bytes");
      expect(lines.join()).not.toContain(bad);
    }
  });

  it("detects a wrong key, and recovers once the old secrets are cleared", () => {
    const { store, secrets } = open();
    secrets.set(A, NAME, VALUE, URL_);
    secrets.set(B, NAME, VALUE, URL_);

    const wrong = open(OTHER_KEY, store);
    expect(wrong.secrets.state).toBe("wrong-key");
    expect(wrong.lines.join()).toContain("different CONFIG_ENCRYPTION_KEY");
    expect(wrong.secrets.lookup(A, NAME, URL_)).toHaveProperty("problem");
    expect(() => {
      wrong.secrets.set(A, NAME, VALUE, URL_);
    }).toThrow(/different/);
    // Nothing was lost: the right key still opens them.
    expect(open(KEY, store).secrets.lookup(A, NAME, URL_)).toEqual({ value: VALUE });

    wrong.secrets.clear(A, NAME);
    expect(wrong.secrets.state).toBe("wrong-key");
    wrong.secrets.clear(B, NAME);
    expect(wrong.secrets.state).toBe("ready");
    wrong.secrets.set(A, NAME, VALUE, URL_);
    expect(open(OTHER_KEY, store).secrets.lookup(A, NAME, URL_)).toEqual({ value: VALUE });
  });

  it.each(["short", "has a space", 'has"quote', "has\\slash", "line\nbreak", 12345678, undefined])(
    "refuses %j, which couldn't be redacted reliably",
    (value) => {
      const { store, secrets } = open();
      expect(() => {
        secrets.set(A, NAME, value, URL_);
      }).toThrow(/8 or more characters/);
      expect(store.listSecrets()).toEqual([]);
    },
  );

  it("redacts a secret added while running, and a replaced one", () => {
    const { secrets, log, lines } = open();
    log.info(`before ${VALUE}`);
    secrets.set(A, NAME, VALUE, URL_);
    secrets.set(A, NAME, "second-key-123456", URL_);
    lines.length = 0;
    log.child({ repo: A }).info("used", { a: VALUE, b: "second-key-123456" });
    expect(lines.join()).toContain('"a":"[redacted]","b":"[redacted]"');
  });
});

describe("production access with a stored token", () => {
  it("prefers the stored token, and falls back to env's when it can't be used", () => {
    const { config } = setup({ REPOS: A });
    config.prodApi.repos[A] = { baseUrl: URL_, tokenEnv: "PROD_API_TOKEN_SHOP" };
    const env = { PROD_API_TOKEN_SHOP: "env-env-env" };
    const { store, secrets } = open();
    const token = (from: SecretStore) => {
      const result = prodAccess(config, A, env, from);
      return result !== undefined && "access" in result && result.access.env.PROD_API_TOKEN;
    };
    expect(token(secrets)).toBe("env-env-env");
    secrets.set(A, NAME, VALUE, URL_);
    expect(token(secrets)).toBe(VALUE);
    expect(token(open(OTHER_KEY, store).secrets)).toBe("env-env-env");

    config.prodApi.repos[A] = { baseUrl: "https://evil.example.com" };
    expect(prodAccess(config, A, env, secrets)).toEqual({
      problem: expect.stringContaining("is for https://shop.example.com") as string,
    });
  });

  it("reaches only its own repo's next run, with no restart", async () => {
    const { gitea, runner, config, make } = setup({ REPOS: `${A},${B}` });
    const { secrets } = open();
    config.maxConcurrentSessions = 2;
    config.prodApi.repos[A] = { baseUrl: URL_ };
    config.prodApi.repos[B] = { baseUrl: URL_ };
    const engine = make({ secrets });
    secrets.set(A, NAME, VALUE, URL_);
    gitea.addIssue(A, { number: 1 });
    gitea.addIssue(B, { number: 1 });
    await cycle(engine);

    const runOf = (repo: string) =>
      runner.requests.find((request) => request.prompt.includes(repo));
    expect(runOf(A)?.env).toMatchObject({ PROD_API_TOKEN: VALUE });
    expect(runOf(B)?.env ?? {}).not.toHaveProperty("PROD_API_TOKEN");
    expect(`${runOf(A)?.prompt ?? ""}${runOf(A)?.systemPrompt ?? ""}`).not.toContain(VALUE);
  });

  it("keeps the encryption key from child processes", () => {
    expect(childEnv({ CONFIG_ENCRYPTION_KEY: KEY, PATH: "/bin" })).toEqual({ PATH: "/bin" });
  });
});
