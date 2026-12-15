/**
 * Shared license types. These describe the *signed* contents of a license — the only
 * fields that are enforced. Keep this in sync with the SDK and Portal copies of the
 * verify logic (the payload shape is the contract between signer and verifiers).
 */
import type { KeyObject } from "node:crypto";

/** Live status of a license as tracked by the backend / reported to clients. */
export type LicenseStatus = "active" | "revoked" | "expired";

/**
 * A license is always an SDK license now — bound to ONE company's app identity, with no
 * device/user cap. `appId` + the signing identity are what stop another company reusing the
 * file. (Portals are no longer license-file based; they are subscription-governed.)
 */
export interface LicensePayload {
  /** Unique id, also the DB primary key. */
  licenseId: string;
  /** The client (organization) this license belongs to. */
  clientId: string;
  /** Unix seconds. */
  issuedAt: number;
  /** Unix seconds. After this, clients treat the license as expired (offline). */
  expiresAt: number;
  /** iOS bundle id / Android package name, e.g. "com.acme.wallet". */
  appId: string;
  /** Apple Team ID (iOS). */
  iosTeamId: string | null;
  /** Android app signing certificate SHA-256 fingerprint. */
  androidCertSha256: string | null;
  /** Enabled feature flags, e.g. ["issuance", "verification"]. */
  features: string[];
}

/** The three parts of a license.lic file (before Base64). */
export interface LicenseDocument {
  payload: LicensePayload;
  /** Base64 Ed25519 signature over canonicalJson(payload). */
  signature: string;
  /** Key id that produced `signature`. */
  kid: string;
}

/** Result of offline verification. */
export type VerifyResult =
  | { ok: true; payload: LicensePayload }
  | { ok: false; reason: string };

/**
 * The signing seam. Today a local Ed25519 key; a future KMS/HSM signer implements the
 * same interface and nothing else in the codebase changes.
 */
export interface SigningAdapter {
  readonly kid: string;
  sign(payloadBytes: Buffer): Buffer;
}

/** Map of kid -> public key (PEM string or KeyObject) used by verifyLicense(). */
export type PublicKeyMap = Record<string, string | KeyObject>;

/** Shape the admin API accepts when issuing a license. */
export interface IssueLimits {
  appId?: string;
  iosTeamId?: string;
  androidCertSha256?: string;
  features?: string[];
}
