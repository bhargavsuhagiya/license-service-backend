/**
 * Password hashing with Node's built-in scrypt (no native dependency).
 * Stored format: `scrypt$<saltHex>$<hashHex>`. Verification is constant-time.
 */
import crypto from "node:crypto";

const KEYLEN = 64;
const SALT_BYTES = 16;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(SALT_BYTES).toString("hex");
  const hash = crypto.scryptSync(password, salt, KEYLEN).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, salt, KEYLEN);
  // Length check guards timingSafeEqual (which throws on mismatched lengths).
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
