/**
 * Admin API — console only (requires ADMIN_API_TOKEN). Manage clients + licenses + audit.
 * These routes are privileged and internal; the public SDK/Portal surface is in client.ts.
 */
import { Router } from "express";
import { customAlphabet } from "nanoid";
import { requireAuth, type AuthedRequest } from "../middleware/requireAuth.js";
import { Client, License, AuditLog, audit } from "../db/models.js";
import {
  issueLicense,
  renewLicense,
  revokeLicense,
  effectiveStatus,
  HttpError,
} from "../services/licenseService.js";
import { sendSdkLicenseEmail } from "../services/emailClient.js";

const nid = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 8);
const router = Router();
router.use(requireAuth);

/** Audit actor = the logged-in admin's email (from the JWT). */
const actorOf = (req: AuthedRequest): string => req.admin?.email ?? "admin";

/* -------------------------------------------------------------------- clients */
router.get("/clients", async (_req, res) => {
  const clients = await Client.findAll({ order: [["createdAt", "DESC"]] });
  res.json(clients);
});

router.post("/clients", async (req, res) => {
  const { companyName } = req.body ?? {};
  if (!companyName) {
    res.status(400).json({ error: "companyName is required" });
    return;
  }
  const client = await Client.create({ id: "cli_" + nid(), ...req.body });
  await audit(actorOf(req), "create_client", client.id, { companyName });
  res.status(201).json(client);
});

router.get("/clients/:id", async (req, res) => {
  const client = await Client.findByPk(req.params.id, { include: [{ model: License }] });
  if (!client) {
    res.status(404).json({ error: "not found" });
    return;
  }
  res.json(client);
});

/**
 * Approve a pending client: flip to active, mint a 30-day SDK license bound to the client's
 * registered app identity, and email them the license.lic file. Email failure does not roll
 * back the approval (the license still exists and can be re-sent via /licenses/:id).
 */
router.post("/clients/:id/approve", async (req, res, next) => {
  try {
    const client = await Client.findByPk(req.params.id);
    if (!client) throw new HttpError(404, "unknown clientId");

    const appId = client.androidPackageName || client.iosBundleId;
    if (!appId) {
      throw new HttpError(
        400,
        "client has no app identity (androidPackageName or iosBundleId) to bind a license to"
      );
    }

    const expiresInDays = Number(req.body?.expiresInDays) || 30;
    const license = await issueLicense({
      clientId: client.id,
      expiresInDays,
      limits: {
        appId,
        androidCertSha256: client.androidCertSha256 ?? undefined,
        iosTeamId: client.iosTeamId ?? undefined,
        features: ["issuance", "verification"],
      },
      actor: actorOf(req),
    });

    client.status = "active";
    await client.save();

    let emailed = false;
    let emailError: string | null = null;
    if (client.email) {
      try {
        await sendSdkLicenseEmail({
          to: client.email,
          userName: client.firstName || client.companyName,
          companyName: client.companyName,
          licenseString: license.licenseString,
          // Human-readable expiry for the email body, e.g. "18 Jan 2026".
          expiresAt: license.expiresAt.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
        });
        emailed = true;
      } catch (e) {
        emailError = (e as Error).message;
      }
    } else {
      emailError = "client has no email address on file";
    }

    await audit(actorOf(req), "approve_client", client.id, {
      licenseId: license.id,
      emailed,
    });
    res.json({
      clientId: client.id,
      status: client.status,
      licenseId: license.id,
      license: license.licenseString,
      expiresAt: license.expiresAt,
      emailed,
      emailError,
    });
  } catch (e) {
    next(e);
  }
});

/* ------------------------------------------------------------------- licenses */
router.get("/licenses", async (req, res) => {
  const where = req.query.clientId ? { clientId: String(req.query.clientId) } : {};
  const licenses = await License.findAll({ where, order: [["createdAt", "DESC"]] });
  res.json(licenses.map((l) => ({ ...l.toJSON(), effectiveStatus: effectiveStatus(l) })));
});

router.post("/licenses", async (req, res, next) => {
  try {
    const { clientId, expiresInDays, limits } = req.body ?? {};
    const row = await issueLicense({ clientId, expiresInDays, limits, actor: actorOf(req) });
    // `license` is the file to hand to the client.
    res.status(201).json({ license: row.licenseString, licenseId: row.id, payload: row.payloadJson });
  } catch (e) {
    next(e);
  }
});

router.get("/licenses/:id", async (req, res) => {
  const row = await License.findByPk(req.params.id);
  if (!row) {
    res.status(404).json({ error: "not found" });
    return;
  }
  res.json({ ...row.toJSON(), effectiveStatus: effectiveStatus(row) });
});

router.post("/licenses/:id/renew", async (req, res, next) => {
  try {
    const row = await renewLicense({
      licenseId: req.params.id,
      expiresInDays: req.body?.expiresInDays,
      actor: actorOf(req),
    });
    res.json({ license: row.licenseString, licenseId: row.id, payload: row.payloadJson });
  } catch (e) {
    next(e);
  }
});

router.post("/licenses/:id/revoke", async (req, res, next) => {
  try {
    const row = await revokeLicense({
      licenseId: req.params.id,
      reason: req.body?.reason,
      actor: actorOf(req),
    });
    res.json({ ok: true, status: row.status });
  } catch (e) {
    next(e);
  }
});

/* ---------------------------------------------------------------------- audit */
router.get("/audit", async (_req, res) => {
  const rows = await AuditLog.findAll({ order: [["createdAt", "DESC"]], limit: 200 });
  res.json(rows);
});

export default router;
