import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { ConfigError } from "./config/load.js";
import { silentLogger, type Logger, type SecretValues } from "./log.js";
import type { SealedSecret, StateStore } from "./state/store.js";

/**
 * Per-project secrets entered in the dashboard (#102), kept in the state
 * database encrypted with AES-256-GCM under CONFIG_ENCRYPTION_KEY.
 *
 * Values go in and never come back out through the dashboard: the API only
 * says whether one is set. Each is added to the shared redaction list before
 * it's stored, so it can't show up in a log, a response or a Gitea comment.
 *
 * Each secret is bound to its repo, its name and the origin it's for. All
 * three are authenticated, so a row edited or moved in the database fails to
 * decrypt, and `lookup` refuses to hand a value out for another origin:
 * otherwise anyone able to edit a project's base URL could have the "write
 * only" token sent to a server of theirs.
 *
 * A missing or wrong key never stops the dispatcher. Stored secrets are
 * unavailable, the reason is shown, and keys from env keep working.
 */

export const PROD_API_SECRET = "prodApiToken";
export const SECRET_NAMES: readonly string[] = [PROD_API_SECRET];

export type SecretState = "ready" | "no-key" | "invalid-key" | "wrong-key";

const REASONS: Record<Exclude<SecretState, "ready">, string> = {
  "no-key": "set CONFIG_ENCRYPTION_KEY to store secrets here",
  "invalid-key": "CONFIG_ENCRYPTION_KEY must be 32 bytes in base64 (openssl rand -base64 32)",
  "wrong-key":
    "stored secrets were encrypted with a different CONFIG_ENCRYPTION_KEY; restore that key, or clear every stored secret to start over with this one",
};

export type SecretLookup = { value: string } | { problem: string } | undefined;

export interface SecretStatus {
  set: boolean;
  updatedAt: string | null;
  /** Why a stored secret isn't being used, or null. */
  problem: string | null;
}

/** Encrypted under the key and stored in `settings`, to tell a wrong key from a right one. */
const CHECK_SETTING = "secret_key_check";
const CHECK_TEXT = "claude-dispatcher";
const CHECK_CONTEXT = "key check";

/** Printable ASCII without spaces, quotes or backslashes, so the redactor finds it in JSON too. */
const VALID_VALUE = /^[!#-[\]-~]{8,4096}$/;

export interface SecretStoreOptions {
  store: StateStore;
  key: string | undefined;
  /** The process-wide redaction list; every secret readable here joins it. */
  values: SecretValues;
  log?: Logger;
}

export class SecretStore {
  private readonly store: StateStore;
  private readonly values: SecretValues;
  private readonly log: Logger;
  private readonly key: Buffer | undefined;
  private current: SecretState;

  constructor({ store, key, values, log = silentLogger }: SecretStoreOptions) {
    this.store = store;
    this.values = values;
    this.log = log;
    this.key = key === undefined ? undefined : parseKey(key);
    this.current = key === undefined ? "no-key" : this.check();
    if (this.current === "ready") {
      for (const secret of store.listSecrets()) {
        const value = this.open(secret);
        if (value === undefined) {
          log.warn("stored secret can't be decrypted; set it again", {
            repo: secret.repo,
            secret: secret.name,
          });
        } else values.add(value);
      }
    } else if (this.current !== "no-key") {
      log.error("stored secrets are unavailable", { reason: this.reason });
    }
  }

  get state(): SecretState {
    return this.current;
  }

  /** Why secrets can't be stored or read, or null. */
  get reason(): string | null {
    return this.current === "ready" ? null : REASONS[this.current];
  }

  /** The secret for use against `url`, or why it can't be used; undefined if none is stored. */
  lookup(repo: string, name: string, url: string): SecretLookup {
    const secret = this.store.getSecret(repo, name);
    if (secret === undefined) return undefined;
    if (this.reason !== null) return { problem: this.reason };
    if (secret.origin !== originOf(url)) {
      return { problem: `the stored token is for ${secret.origin}; enter it again to use it here` };
    }
    const value = this.open(secret);
    return value === undefined
      ? { problem: "the stored token can't be decrypted; enter it again" }
      : { value };
  }

  /** What the dashboard may know about a secret. */
  status(repo: string, name: string, url: string | undefined): SecretStatus {
    const secret = this.store.getSecret(repo, name);
    if (secret === undefined) return { set: false, updatedAt: null, problem: null };
    const found = url === undefined ? undefined : this.lookup(repo, name, url);
    return {
      set: true,
      updatedAt: secret.updatedAt,
      problem:
        url === undefined
          ? "there is no base URL to use it with"
          : found !== undefined && "problem" in found
            ? found.problem
            : null,
    };
  }

  set(repo: string, name: string, value: unknown, url: string): void {
    if (this.key === undefined || this.reason !== null) {
      throw new ConfigError(this.reason ?? REASONS["no-key"]);
    }
    if (typeof value !== "string" || !VALID_VALUE.test(value)) {
      throw new ConfigError(
        "a secret must be 8 or more characters, without spaces, quotes or backslashes",
      );
    }
    this.values.add(value);
    const origin = originOf(url);
    this.store.saveSecret({
      repo,
      name,
      origin,
      ...seal(this.key, value, context(repo, name, origin)),
    });
  }

  /** Works without a usable key, so a lost one can be recovered from. */
  clear(repo: string, name: string): void {
    this.store.deleteSecret(repo, name);
    if (this.current === "wrong-key") {
      this.current = this.check();
      if (this.current === "ready") this.log.info("no old secrets left; using the new key");
    }
  }

  private open(secret: SealedSecret): string | undefined {
    if (this.key === undefined) return undefined;
    return unseal(this.key, secret, context(secret.repo, secret.name, secret.origin));
  }

  private check(): SecretState {
    if (this.key === undefined) return "invalid-key";
    const saved = this.store.getSetting(CHECK_SETTING);
    if (saved !== undefined) {
      const [iv = "", tag = "", ciphertext = ""] = saved.split(".");
      const sealed = {
        iv: Buffer.from(iv, "base64"),
        tag: Buffer.from(tag, "base64"),
        ciphertext: Buffer.from(ciphertext, "base64"),
      };
      if (unseal(this.key, sealed, CHECK_CONTEXT) === CHECK_TEXT) return "ready";
    }
    if (this.store.listSecrets().length > 0) return "wrong-key";
    const { iv, tag, ciphertext } = seal(this.key, CHECK_TEXT, CHECK_CONTEXT);
    this.store.setSetting(
      CHECK_SETTING,
      [iv, tag, ciphertext].map((part) => part.toString("base64")).join("."),
    );
    return "ready";
  }
}

interface Sealed {
  iv: Buffer;
  tag: Buffer;
  ciphertext: Buffer;
}

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function seal(key: Buffer, text: string, aad: string): Sealed {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return { iv, tag: cipher.getAuthTag(), ciphertext };
}

/** The text, or undefined if the key is wrong or anything was changed. */
function unseal(key: Buffer, sealed: Sealed, aad: string): string | undefined {
  try {
    const decipher = createDecipheriv(ALGORITHM, key, sealed.iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(aad));
    decipher.setAuthTag(sealed.tag);
    return Buffer.concat([decipher.update(sealed.ciphertext), decipher.final()]).toString("utf8");
  } catch {
    return undefined;
  }
}

/** What a secret is bound to, unambiguously. */
const context = (...parts: string[]) => JSON.stringify(parts);

const originOf = (url: string) => new URL(url).origin;

function parseKey(text: string): Buffer | undefined {
  const trimmed = text.trim();
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(trimmed)) return undefined;
  const key = Buffer.from(trimmed, "base64");
  return key.length === 32 ? key : undefined;
}
