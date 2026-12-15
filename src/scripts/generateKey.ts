/**
 * One-time (or per-rotation) Ed25519 key generation.
 * Writes keys/<kid>.private.pem + keys/<kid>.public.pem and prints the PUBLIC key in the
 * form the SDK / Portals embed. The private key must NEVER be committed or shared.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KEYS_DIR = path.resolve(__dirname, "../../keys");

const kid = process.env.SIGNING_KID || process.argv[2] || "tg-2026-01";

fs.mkdirSync(KEYS_DIR, { recursive: true });

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const privPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();

const privFile = path.join(KEYS_DIR, `${kid}.private.pem`);
const pubFile = path.join(KEYS_DIR, `${kid}.public.pem`);
fs.writeFileSync(privFile, privPem, { mode: 0o600 });
fs.writeFileSync(pubFile, pubPem);

console.log(`\n✔ Generated Ed25519 key pair for kid "${kid}"`);
console.log(`  private: ${privFile}  (keep secret; gitignored)`);
console.log(`  public : ${pubFile}`);
console.log(`\n--- PUBLIC KEY (embed this in the SDK & Portals) ---\n`);
console.log(pubPem);
console.log(`--- kid map entry for clients ---`);
console.log(JSON.stringify({ [kid]: pubPem.trim() }, null, 2));
console.log();
