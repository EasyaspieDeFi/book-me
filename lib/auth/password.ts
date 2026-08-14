import { randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { promisify } from "node:util";

/**
 * Password hashing.
 *
 * scrypt from node:crypto rather than bcrypt or argon2: both of those are
 * native modules that have to compile per platform, and scrypt is a memory-hard
 * KDF designed for exactly this. One less thing to rebuild on a Node upgrade.
 *
 * The deliberate contrast with lib/auth/tokens.ts: session tokens are hashed
 * with plain SHA-256 because 256 CSPRNG bits have nothing to guess. A password
 * is low-entropy and chosen by a human, so it needs a hash that is slow and
 * memory-hard on purpose.
 */

// promisify resolves to the overload without options, which is the one we never
// use — every call passes explicit cost parameters.
const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: ScryptOptions
) => Promise<Buffer>;

const SALT_BYTES = 16;
const KEY_BYTES = 64;
// N=2^15 costs ~32MB and tens of milliseconds per hash. Node's default maxmem
// is 32MB, which this would sit exactly on top of, so it is raised below.
const COST = 2 ** 15;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const MAXMEM = 64 * 1024 * 1024;

/** Stored as `scrypt$N$r$p$salt$key`, so the cost can be raised later without orphaning old rows. */
const PREFIX = "scrypt";

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 200;

async function derive(password: string, salt: Buffer): Promise<Buffer> {
  return scrypt(password.normalize("NFKC"), salt, KEY_BYTES, {
    N: COST,
    r: BLOCK_SIZE,
    p: PARALLELIZATION,
    maxmem: MAXMEM,
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt);
  return [PREFIX, COST, BLOCK_SIZE, PARALLELIZATION, salt.toString("base64"), key.toString("base64")].join("$");
}

/**
 * Checks a password against a stored hash.
 *
 * Never throws on a malformed hash — a corrupted row must read as "wrong
 * password", not as a 500 that tells an attacker the row is interesting.
 */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;

  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== PREFIX) return false;

  const [, costRaw, blockRaw, parallelRaw, saltRaw, keyRaw] = parts;
  const cost = Number(costRaw);
  const block = Number(blockRaw);
  const parallel = Number(parallelRaw);
  if (!Number.isInteger(cost) || !Number.isInteger(block) || !Number.isInteger(parallel)) return false;

  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(saltRaw, "base64");
    expected = Buffer.from(keyRaw, "base64");
  } catch {
    return false;
  }
  // The derived length is KEY_BYTES, never whatever the stored row claims.
  // Deriving to `expected.length` would mean a hash truncated in the database
  // still verified — the short key would match its own prefix — which hands
  // anyone who can write a shorter value a way in.
  if (salt.length === 0 || expected.length !== KEY_BYTES) return false;

  let actual: Buffer;
  try {
    actual = await scrypt(password.normalize("NFKC"), salt, KEY_BYTES, {
      N: cost,
      r: block,
      p: parallel,
      maxmem: MAXMEM,
    });
  } catch {
    // Parameters out of range for this Node build. Same answer as a bad password.
    return false;
  }

  // Lengths already match by construction, but timingSafeEqual throws if they
  // ever do not, and a throw here would be a 500 on a wrong password.
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

/**
 * Length only, plus a check against the handful of passwords that get tried
 * first. A composition rule ("one capital, one symbol") pushes people towards
 * `Password1!`, which is worse than a long thing they will actually remember.
 */
export function validatePassword(password: string): { ok: true } | { ok: false; error: string } {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: `Use at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, error: "That password is too long." };
  }
  if (COMMON.has(password.toLowerCase().trim())) {
    return { ok: false, error: "That password is too easy to guess. Pick something else." };
  }
  return { ok: true };
}

const COMMON = new Set([
  "password",
  "password1",
  "password123",
  "passw0rd",
  "1234567890",
  "12345678901",
  "123456789012",
  "qwertyuiop",
  "letmein123",
  "iloveyou123",
  "administrator",
  "changeme123",
]);
