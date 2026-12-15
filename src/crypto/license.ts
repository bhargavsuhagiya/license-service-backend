/**
 * License format + build/verify.
 *
 * A license file is: Base64( JSON{ payload, signature, kid } ).
 *  - `buildLicense`  is used by the backend to sign.
 *  - `verifyLicense` is the EXACT offline logic the SDK and Portals also run. It is kept
 *    dependency-free (only node:crypto + canonicalJson) so it can be copied verbatim into
 *    those repos.
 */
import crypto from "node:crypto";
import { canonicalJson } from "./canonicalJson.js";
import type {
  LicenseDocument,
  LicensePayload,
  PublicKeyMap,
  SigningAdapter,
  VerifyResult,
} from "../types.js";

/** Build a signed, Base64-encoded license string from a payload + a signer. */
export function buildLicense(payload: LicensePayload, signer: SigningAdapter): string {
  const bytes = Buffer.from(canonicalJson(payload));
  const signature = signer.sign(bytes).toString("base64");
  const doc: LicenseDocument = { payload, signature, kid: signer.kid };
  return Buffer.from(JSON.stringify(doc)).toString("base64");
}

/**
 * Verify a license string against a map of { kid -> publicKey }. Pure + offline:
 * no network, no DB. Returns a discriminated union so callers get `payload` only when ok.
 */
export function verifyLicense(licB64: string, publicKeys: PublicKeyMap): VerifyResult {
  let doc: Partial<LicenseDocument>;
  try {
    doc = JSON.parse(Buffer.from(licB64, "base64").toString("utf8")) as LicenseDocument;
  } catch {
    return { ok: false, reason: "malformed license" };
  }

  const { payload, signature, kid } = doc;
  if (!payload || !signature || !kid) return { ok: false, reason: "missing fields" };

  const pub = publicKeys[kid];
  if (!pub) return { ok: false, reason: `unknown kid: ${kid}` };

  const bytes = Buffer.from(canonicalJson(payload));
  let ok = false;
  try {
    ok = crypto.verify(null, bytes, pub, Buffer.from(signature, "base64"));
  } catch {
    return { ok: false, reason: "signature check failed" };
  }
  if (!ok) return { ok: false, reason: "invalid signature" };
  return { ok: true, payload };
}

/** Pull just the Base64 signature out of a license string (used when persisting rows). */
export function extractSignature(licB64: string): string {
  const doc = JSON.parse(Buffer.from(licB64, "base64").toString("utf8")) as LicenseDocument;
  return doc.signature;
}

/** Current time in Unix seconds (the unit used throughout payloads). */
export const nowSeconds = (): number => Math.floor(Date.now() / 1000);
