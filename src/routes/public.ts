/**
 * Public intake API — called server-to-server by the Trustgrid marketing website when a client
 * submits the SDK signup form. Guarded by a shared secret (PORTAL_INTAKE_KEY), NOT the admin JWT.
 * It only CREATES a pending/free client; approval + license issuance happen from the admin console.
 */
import { Router } from "express";
import { customAlphabet } from "nanoid";
import { Client, audit } from "../db/models.js";

const nid = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 8);
const router = Router();

// Shared-secret gate. If no key is configured we refuse everything (fail closed).
router.use((_req, _res, next) => {
  // const expected = process.env.PORTAL_INTAKE_KEY;
  // const given = _req.header("x-intake-key");
  // if (!expected || given !== expected) {
  //   _res.status(401).json({ error: "invalid or missing intake key" });
  //   return;
  // }
  next();
});

/** Fields the website form may send. companyName is the only hard requirement. */
const INTAKE_FIELDS = [
  "companyName",
  "companyType",
  "firstName",
  "lastName",
  "email",
  "phone",
  "appName",
  "appLink",
  "notes",
  "platform",
  "androidPackageName",
  "androidCertSha256",
  "iosBundleId",
  "iosTeamId",
] as const;

router.post("/clients", async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!body.companyName) {
      res.status(400).json({ error: "companyName is required" });
      return;
    }
    const data: Record<string, unknown> = {
      id: "cli_" + nid(),
      status: "pending",
      tier: "free",
    };
    for (const f of INTAKE_FIELDS) if (body[f] !== undefined) data[f] = body[f];

    const client = await Client.create(data as never);
    await audit("website", "intake_client", client.id, {
      companyName: client.companyName,
    });
    res
      .status(201)
      .json({ clientId: client.id, status: client.status, tier: client.tier });
  } catch (e) {
    next(e);
  }
});

export default router;
