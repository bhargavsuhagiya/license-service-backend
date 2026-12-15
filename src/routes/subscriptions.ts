/**
 * Admin API for subscription management (console only — requires an admin JWT).
 *
 *   /admin/subscription-plans        the shared catalog (lives in the portals DB)
 *   /admin/subscriptions             tenant (network) ↔ plan assignments (lives here)
 *
 * The public, unauthenticated gating endpoint for portals is in client.ts.
 */
import { Router } from "express";
import { requireAuth, type AuthedRequest } from "../middleware/requireAuth.js";
import { effectiveStatus } from "../services/subscriptionService.js";
import * as subs from "../services/subscriptionService.js";
import { HttpError } from "../services/licenseService.js";

const router = Router();
router.use(requireAuth);

const actorOf = (req: AuthedRequest): string => req.admin?.email ?? "admin";

/** Parse a numeric path id, rejecting junk (e.g. "NaN") with a clean 400. */
function id(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n)) throw new HttpError(400, `invalid id "${raw}"`);
  return n;
}

/* ---------------------------------------------------- subscription plans */
router.get("/subscription-plans", async (req, res, next) => {
  try {
    const active =
      req.query.active === undefined ? undefined : String(req.query.active) === "true";
    res.json(await subs.listPlans({ active }));
  } catch (e) {
    next(e);
  }
});

router.post("/subscription-plans", async (req, res, next) => {
  try {
    res.status(201).json(await subs.createPlan(req.body ?? {}, actorOf(req)));
  } catch (e) {
    next(e);
  }
});

router.get("/subscription-plans/:id", async (req, res, next) => {
  try {
    res.json(await subs.getPlan(id(req.params.id)));
  } catch (e) {
    next(e);
  }
});

router.put("/subscription-plans/:id", async (req, res, next) => {
  try {
    res.json(await subs.updatePlan(id(req.params.id), req.body ?? {}, actorOf(req)));
  } catch (e) {
    next(e);
  }
});

router.delete("/subscription-plans/:id", async (req, res, next) => {
  try {
    await subs.deletePlan(id(req.params.id), actorOf(req));
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

/* ------------------------------------------------------- subscriptions */
router.get("/subscriptions", async (req, res, next) => {
  try {
    const rows = await subs.listSubscriptions({
      userId: req.query.userId ? Number(req.query.userId) : undefined,
      status: req.query.status ? (String(req.query.status) as never) : undefined,
    });
    res.json(rows.map((r) => ({ ...r.toJSON(), effectiveStatus: effectiveStatus(r) })));
  } catch (e) {
    next(e);
  }
});

router.post("/subscriptions", async (req, res, next) => {
  try {
    res.status(201).json(await subs.createSubscription(req.body ?? {}, actorOf(req)));
  } catch (e) {
    next(e);
  }
});

router.get("/subscriptions/:id", async (req, res, next) => {
  try {
    const row = await subs.getSubscription(id(req.params.id));
    res.json({ ...row.toJSON(), effectiveStatus: effectiveStatus(row) });
  } catch (e) {
    next(e);
  }
});

router.patch("/subscriptions/:id", async (req, res, next) => {
  try {
    res.json(await subs.updateSubscription(id(req.params.id), req.body ?? {}, actorOf(req)));
  } catch (e) {
    next(e);
  }
});

router.post("/subscriptions/:id/cancel", async (req, res, next) => {
  try {
    res.json(await subs.cancelSubscription(id(req.params.id), actorOf(req)));
  } catch (e) {
    next(e);
  }
});

router.delete("/subscriptions/:id", async (req, res, next) => {
  try {
    await subs.deleteSubscription(id(req.params.id), actorOf(req));
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

/* ------------------------------------------------------------ ncc users */
// List all NCC users (network owners) with their network count + subscription limits.
router.get("/ncc-users", async (_req, res, next) => {
  try {
    res.json(await subs.listNccUsers());
  } catch (e) {
    next(e);
  }
});

// Set a user's per-feature limits / status / expiry (upserts their subscription row).
router.put("/ncc-users/:userId/limits", async (req, res, next) => {
  try {
    const row = await subs.setUserLimits(id(req.params.userId), req.body ?? {}, actorOf(req));
    res.json({ ...row.toJSON(), effectiveStatus: effectiveStatus(row) });
  } catch (e) {
    next(e);
  }
});

export default router;
