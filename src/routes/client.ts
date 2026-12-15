/**
 * Client API — public, read-only. Called by the SDK and the Portals (the heartbeat).
 * It NEVER changes a license; it only reveals status + a trusted server time, so it is
 * safe to expose publicly.
 */
import { Router } from "express";
import { License, SigningKey } from "../db/models.js";
import { effectiveStatus } from "../services/licenseService.js";
import { resolveStatus } from "../services/subscriptionService.js";

const router = Router();

/**
 * The heartbeat. Every install of a company's app calls this with the SAME licenseId,
 * which is exactly why one revoke reaches the whole company. `serverTime` is the trusted
 * time source clients use for the clock-rollback guard.
 */
router.get("/licenses/:id/status", async (req, res) => {
  const row = await License.findByPk(req.params.id);
  if (!row) {
    res.status(404).json({ status: "unknown" });
    return;
  }
  res.json({
    status: effectiveStatus(row),
    expiresAt: Math.floor(new Date(row.expiresAt).getTime() / 1000),
    serverTime: Math.floor(Date.now() / 1000),
  });
});

/**
 * Subscription gating for a portals subscriber. A portal calls this with its userId to decide
 * whether it may serve traffic — the subscription-based replacement for the platform-license
 * heartbeat. Read-only, so it is safe to expose publicly.
 */
router.get("/subscriptions/status", async (req, res, next) => {
  try {
    const userId = Number(req.query.userId);
    if (!Number.isFinite(userId)) {
      res.status(400).json({ error: "userId query param is required" });
      return;
    }
    const result = await resolveStatus(userId);
    res.json({ ...result, serverTime: Math.floor(Date.now() / 1000) });
  } catch (e) {
    next(e);
  }
});

/** Public keys by kid — optional (clients also embed these at build time). */
router.get("/.well-known/tg-keys", async (_req, res) => {
  const keys = await SigningKey.findAll({ where: { active: true } });
  res.json(keys.reduce<Record<string, string>>((acc, k) => ({ ...acc, [k.kid]: k.publicKey }), {}));
});

export default router;
