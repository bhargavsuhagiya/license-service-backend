/**
 * The SigningAdapter seam. Today: a local Ed25519 private key (LocalKeySigner).
 * To move to a KMS/HSM later, implement `SigningAdapter` with a remote sign() call and
 * swap `loadSigner()` — nothing else in the codebase changes.
 */
import fs from "node:fs";
import path from "node:path";
import crypto, { type KeyObject } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { SigningAdapter } from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KEYS_DIR = path.resolve(__dirname, "../../keys");

/** Signs bytes with a locally-held Ed25519 private key. */
export class LocalKeySigner implements SigningAdapter {
  constructor(
    private readonly privateKey: KeyObject,
    public readonly kid: string
  ) {}

  /** Ed25519: the algorithm arg is null; the key type selects EdDSA. */
  sign(payloadBytes: Buffer): Buffer {
    return crypto.sign(null, payloadBytes, this.privateKey);
  }
}

/**
 * Build the active signer from configuration.
 * Private key: `SIGNING_PRIVATE_KEY` (PEM) if set, else keys/<kid>.private.pem from
 * `npm run keygen` (dev convenience). In real deployments the env var is loaded from a
 * secrets manager and the keys/ file does not exist.
 */
export function loadSigner(): SigningAdapter {
  const kid = process.env.SIGNING_KID || "tg-2026-01";
  let pem = process.env.SIGNING_PRIVATE_KEY;

  if (!pem) {
    const file = path.join(KEYS_DIR, `${kid}.private.pem`);
    if (!fs.existsSync(file)) {
      throw new Error(
        `No signing key found. Set SIGNING_PRIVATE_KEY or run "npm run keygen" (expected ${file}).`
      );
    }
    pem = fs.readFileSync(file, "utf8");
  }

  const privateKey = crypto.createPrivateKey(pem);
  return new LocalKeySigner(privateKey, kid);
}
