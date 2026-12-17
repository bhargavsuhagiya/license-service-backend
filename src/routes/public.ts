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
router.use((req, res, next) => {
  const expected = process.env.PORTAL_INTAKE_KEY;
  const given = req.header("x-intake-key");
  if (!expected || given !== expected) {
    res.status(401).json({ error: "invalid or missing intake key" });
    return;
  }
  next();
});

/** Optional, free-form fields the website form may also send (copied through if present). */
const OPTIONAL_FIELDS = [
  "companyType", "firstName", "lastName", "appName", "appLink", "notes", "platform",
] as const;

/** Trim a value to a string (empty string for anything non-string / absent). */
function asText(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

router.post("/clients", async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;

    const companyName = asText(body.companyName);
    const email = asText(body.email);
    const phone = asText(body.phone);
    // React Native apps use ONE identifier for both platforms, so the website sends a single
    // `packageName`. We save it to BOTH androidPackageName and iosBundleId. (Legacy callers that
    // still send androidPackageName / iosBundleId are accepted as a fallback.)
    const packageName =
      asText(body.packageName) || asText(body.androidPackageName) || asText(body.iosBundleId);

    // All four are mandatory to create a client.
    const missing: string[] = [];
    if (!companyName) missing.push("companyName");
    if (!email) missing.push("email");
    if (!phone) missing.push("phone");
    if (!packageName) missing.push("packageName");
    if (missing.length > 0) {
      res.status(400).json({ error: "missing required fields", fields: missing });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: "invalid email address" });
      return;
    }

    const data: Record<string, unknown> = {
      id: "cli_" + nid(),
      status: "pending",
      tier: "free",
      companyName,
      email,
      phone,
      // Same value for both — RN apps share one app identifier.
      androidPackageName: packageName,
      iosBundleId: packageName,
    };
    for (const f of OPTIONAL_FIELDS) if (body[f] !== undefined) data[f] = body[f];

    const client = await Client.create(data as never);
    await audit("website", "intake_client", client.id, { companyName, packageName });
    res.status(201).json({ clientId: client.id, status: client.status, tier: client.tier });
  } catch (e) {
    next(e);
  }
});

export default router;
