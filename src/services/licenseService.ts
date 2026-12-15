/**
 * License business logic: assemble payloads, sign, persist, audit; renew; revoke.
 * Routes stay thin — all the rules live here.
 */
import { customAlphabet } from "nanoid";
import { License, Client, audit } from "../db/models.js";
import { buildLicense, extractSignature, nowSeconds } from "../crypto/license.js";
import { loadSigner } from "../crypto/signer.js";
import type { IssueLimits, LicensePayload, LicenseStatus } from "../types.js";

const nid = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 12);

/** An error carrying an HTTP status for the central error handler. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
  }
}

interface IssueArgs {
  clientId: string;
  expiresInDays?: number;
  limits?: IssueLimits;
  actor: string;
}

/** Build the signed SDK payload — bound to a company's app identity (appId + signing identity). */
function buildPayload(args: {
  clientId: string;
  expiresInDays: number;
  limits: IssueLimits;
}): LicensePayload {
  const { clientId, expiresInDays, limits } = args;
  const issuedAt = nowSeconds();
  const expiresAt = issuedAt + expiresInDays * 86400;
  const licenseId = "lic_" + nid();

  return {
    licenseId,
    clientId,
    issuedAt,
    expiresAt,
    appId: limits.appId!,
    iosTeamId: limits.iosTeamId ?? null,
    androidCertSha256: limits.androidCertSha256 ?? null,
    features: limits.features ?? [],
  };
}

/** Validate the request before we sign anything. Returns an error message or null. */
function validate(limits: IssueLimits): string | null {
  if (!limits.appId) return "license requires limits.appId (app bundle id / package name)";
  return null;
}

/** Issue + sign + persist a new license. Returns the created row (incl. licenseString). */
export async function issueLicense(args: IssueArgs): Promise<License> {
  const { clientId, expiresInDays = 90, limits = {}, actor } = args;

  const client = await Client.findByPk(clientId);
  if (!client) throw new HttpError(404, "unknown clientId");

  const bad = validate(limits);
  if (bad) throw new HttpError(400, bad);

  const payload = buildPayload({ clientId, expiresInDays, limits });
  const signer = loadSigner();
  const licenseString = buildLicense(payload, signer);

  const row = await License.create({
    id: payload.licenseId,
    clientId,
    kid: signer.kid,
    payloadJson: payload,
    signature: extractSignature(licenseString),
    licenseString,
    status: "active",
    issuedAt: new Date(payload.issuedAt * 1000),
    expiresAt: new Date(payload.expiresAt * 1000),
  });
  await audit(actor, "issue", payload.licenseId, { clientId });
  return row;
}

/** Renew = issue a fresh license (new id, later expiry) carrying the same terms. */
export async function renewLicense(args: {
  licenseId: string;
  expiresInDays?: number;
  actor: string;
}): Promise<License> {
  const old = await License.findByPk(args.licenseId);
  if (!old) throw new HttpError(404, "unknown licenseId");

  const p = old.payloadJson;
  const limits: IssueLimits = {
    appId: p.appId,
    iosTeamId: p.iosTeamId ?? undefined,
    androidCertSha256: p.androidCertSha256 ?? undefined,
    features: p.features,
  };

  const fresh = await issueLicense({
    clientId: old.clientId,
    expiresInDays: args.expiresInDays ?? 90,
    limits,
    actor: args.actor,
  });
  await audit(args.actor, "renew", fresh.id, { renewedFrom: args.licenseId });
  return fresh;
}

/** Revoke = flip status to 'revoked'. Clients discover it on their next status check. */
export async function revokeLicense(args: {
  licenseId: string;
  reason?: string;
  actor: string;
}): Promise<License> {
  const row = await License.findByPk(args.licenseId);
  if (!row) throw new HttpError(404, "unknown licenseId");
  row.status = "revoked";
  row.revokedAt = new Date();
  row.revokeReason = args.reason ?? null;
  await row.save();
  await audit(args.actor, "revoke", args.licenseId, { reason: args.reason ?? null });
  return row;
}

/** Status as clients see it: an active license past expiry reports 'expired'. */
export function effectiveStatus(row: License): LicenseStatus {
  if (row.status === "active" && Date.now() > new Date(row.expiresAt).getTime())
    return "expired";
  return row.status;
}
