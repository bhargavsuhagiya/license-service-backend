/**
 * Subscription management — the portal-side replacement for platform licenses.
 *
 * Everything lives in the shared portals DB (we create NO new tables):
 *   - SubscriptionPlan   the plan catalog.
 *   - Subscription       one row per subscriber (userId) → plan, with accountLimit + dates.
 *
 * This service only reads/writes those existing tables; routes stay thin.
 */
import { Op, fn, col } from "sequelize";
import { audit } from "../db/models.js";
import {
  SubscriptionPlan,
  Subscription,
  User,
  Network,
  LIMIT_FIELDS,
  type LimitField,
  type SubscriptionStatus,
} from "../db/portalsModels.js";
import { portalsConfigured } from "../db/portalsSequelize.js";
import { HttpError } from "./licenseService.js";

/** Pull just the numeric limit fields out of a request body (ignore anything else). */
function pickLimits(body: Record<string, unknown>): Partial<Record<LimitField, number>> {
  const out: Partial<Record<LimitField, number>> = {};
  for (const k of LIMIT_FIELDS) {
    if (body[k] !== undefined && body[k] !== null) {
      const n = Number(body[k]);
      if (!Number.isFinite(n) || n < 0) throw new HttpError(400, `${k} must be a non-negative number`);
      out[k] = Math.floor(n);
    }
  }
  return out;
}

/** The limit values as a plain object, for API responses. */
function limitsOf(row: Subscription): Record<LimitField, number> {
  const out = {} as Record<LimitField, number>;
  for (const k of LIMIT_FIELDS) out[k] = row[k];
  return out;
}

/** Columns a caller may set on a plan — everything else in the body is ignored. */
const PLAN_FIELDS = [
  "name", "label", "amount", "issuer_amount", "verifier_amount", "active",
  "prices", "amountPrefix", "interval", "currencyPrefix", "currencySuffix", "action",
] as const;

function pickPlan(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of PLAN_FIELDS) if (k in body) out[k] = body[k];
  return out;
}

function ensurePortals(): void {
  if (!portalsConfigured) {
    throw new HttpError(503, "portals DB not configured (set PORTALS_PG* env vars)");
  }
}

/* --------------------------------------------------------------------- plans */
export async function listPlans(opts: { active?: boolean } = {}): Promise<SubscriptionPlan[]> {
  ensurePortals();
  const where = opts.active === undefined ? {} : { active: opts.active };
  return SubscriptionPlan.findAll({ where, order: [["amount", "ASC"]] });
}

export async function getPlan(id: number): Promise<SubscriptionPlan> {
  ensurePortals();
  const row = await SubscriptionPlan.findByPk(id);
  if (!row) throw new HttpError(404, "subscription plan not found");
  return row;
}

export async function createPlan(
  body: Record<string, unknown>,
  actor: string
): Promise<SubscriptionPlan> {
  ensurePortals();
  const data = pickPlan(body);
  if (!data.name) throw new HttpError(400, "name is required");
  if (data.amount === undefined || data.amount === null)
    throw new HttpError(400, "amount is required");
  const row = await SubscriptionPlan.create(data as never);
  await audit(actor, "subscription_plan.create", String(row.id), { name: row.name });
  return row;
}

export async function updatePlan(
  id: number,
  body: Record<string, unknown>,
  actor: string
): Promise<SubscriptionPlan> {
  const row = await getPlan(id);
  await row.update(pickPlan(body) as never);
  await audit(actor, "subscription_plan.update", String(id), null);
  return row;
}

export async function deletePlan(id: number, actor: string): Promise<void> {
  const row = await getPlan(id);
  // Refuse to orphan subscriptions that point at this plan.
  const inUse = await Subscription.count({ where: { planId: id } });
  if (inUse > 0) throw new HttpError(409, `plan is in use by ${inUse} subscription(s)`);
  await row.destroy();
  await audit(actor, "subscription_plan.delete", String(id), null);
}

/* ------------------------------------------------------------- subscriptions */
interface SubscriptionInput {
  userId?: number;
  planId?: number | null;
  status?: SubscriptionStatus;
  startDate?: string | Date | null;
  expiryDate?: string | Date | null;
  approvedBy?: string | null;
  // per-feature caps (any subset)
  maxNccSubusers?: number;
  maxNetworks?: number;
  maxIssuersPerNetwork?: number;
  maxVerifiersPerNetwork?: number;
  maxServicesPerIssuer?: number;
  maxClaimsPerVerifier?: number;
  maxDidsPerNetwork?: number;
}

export async function listSubscriptions(
  filter: { userId?: number; status?: SubscriptionStatus } = {}
): Promise<Subscription[]> {
  ensurePortals();
  const where: Record<string, unknown> = {};
  if (filter.userId !== undefined) where.userId = filter.userId;
  if (filter.status) where.status = filter.status;
  return Subscription.findAll({ where, order: [["id", "DESC"]] });
}

export async function getSubscription(id: number): Promise<Subscription> {
  ensurePortals();
  const row = await Subscription.findByPk(id);
  if (!row) throw new HttpError(404, "subscription not found");
  return row;
}

export async function createSubscription(
  input: SubscriptionInput,
  actor: string
): Promise<Subscription> {
  ensurePortals();
  if (input.userId === undefined || input.userId === null) {
    throw new HttpError(400, "userId is required");
  }
  if (input.planId !== undefined && input.planId !== null) await getPlan(input.planId);

  const row = await Subscription.create({
    userId: input.userId,
    planId: input.planId ?? null,
    status: input.status ?? "pending",
    startDate: input.startDate ? new Date(input.startDate) : null,
    expiryDate: input.expiryDate ? new Date(input.expiryDate) : null,
    approvedBy: input.approvedBy ?? actor,
    ...pickLimits(input as Record<string, unknown>),
  });
  await audit(actor, "subscription.create", String(row.id), {
    userId: row.userId, planId: row.planId,
  });
  return row;
}

export async function updateSubscription(
  id: number,
  input: SubscriptionInput,
  actor: string
): Promise<Subscription> {
  const row = await getSubscription(id);
  if (input.planId !== undefined && input.planId !== null) await getPlan(input.planId);
  const patch: Record<string, unknown> = { ...pickLimits(input as Record<string, unknown>) };
  for (const k of ["userId", "planId", "status", "approvedBy"] as const) {
    if (input[k] !== undefined) patch[k] = input[k];
  }
  if (input.startDate !== undefined)
    patch.startDate = input.startDate ? new Date(input.startDate) : null;
  if (input.expiryDate !== undefined)
    patch.expiryDate = input.expiryDate ? new Date(input.expiryDate) : null;
  await row.update(patch as never);
  await audit(actor, "subscription.update", String(id), null);
  return row;
}

/** Cancel = suspend the subscription (the table has no 'cancelled' state). */
export async function cancelSubscription(id: number, actor: string): Promise<Subscription> {
  const row = await getSubscription(id);
  await row.update({ status: "suspended" });
  await audit(actor, "subscription.cancel", String(id), null);
  return row;
}

export async function deleteSubscription(id: number, actor: string): Promise<void> {
  const row = await getSubscription(id);
  await row.destroy();
  await audit(actor, "subscription.delete", String(id), null);
}

/* -------------------------------------------------------------------- gating */
/** Status as a portal sees it — an active row past its expiry reports 'expired'. */
export function effectiveStatus(row: Subscription): SubscriptionStatus {
  if (
    row.status === "active" &&
    row.expiryDate &&
    Date.now() > new Date(row.expiryDate).getTime()
  ) {
    return "expired";
  }
  return row.status;
}

export interface SubscriptionStatusResult {
  active: boolean;
  status: SubscriptionStatus | "none";
  subscriptionId: number | null;
  userId: number;
  limits: Record<LimitField, number> | null;
  planId: number | null;
  plan: {
    id: number;
    name: string;
    entitlements: {
      issuers: number | null;
      verifiers: number | null;
      amount: number;
      interval: number | null;
    };
  } | null;
  startDate: Date | null;
  expiryDate: Date | null;
}

/**
 * Resolve the gating decision for a subscriber (userId). A portal calls this to decide whether
 * it may serve traffic. Picks the subscriber's most recent subscription, computes its effective
 * status, and attaches the plan's entitlements when a plan is set.
 */
export async function resolveStatus(userId: number): Promise<SubscriptionStatusResult> {
  ensurePortals();
  const row = await Subscription.findOne({
    where: { userId, status: { [Op.ne]: "suspended" } },
    order: [["id", "DESC"]],
  });

  if (!row) {
    return {
      active: false, status: "none", subscriptionId: null, userId,
      limits: null, planId: null, plan: null, startDate: null, expiryDate: null,
    };
  }

  const status = effectiveStatus(row);
  let plan: SubscriptionStatusResult["plan"] = null;
  if (row.planId) {
    const p = await SubscriptionPlan.findByPk(row.planId);
    if (p) {
      plan = {
        id: p.id,
        name: p.name,
        entitlements: {
          issuers: p.issuer_amount ?? null,
          verifiers: p.verifier_amount ?? null,
          amount: p.amount,
          interval: p.interval ?? null,
        },
      };
    }
  }

  return {
    active: status === "active",
    status,
    subscriptionId: row.id,
    userId,
    limits: limitsOf(row),
    planId: row.planId ?? null,
    plan,
    startDate: row.startDate ?? null,
    expiryDate: row.expiryDate ?? null,
  };
}

/* ----------------------------------------------------------------- ncc users */
export interface NccUserRow {
  userId: number;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  organization: string | null;
  networkCount: number;
  subscription:
    | {
        id: number;
        status: SubscriptionStatus;
        effectiveStatus: SubscriptionStatus;
        planId: number | null;
        startDate: Date | null;
        expiryDate: Date | null;
        limits: Record<LimitField, number>;
      }
    | null;
}

/**
 * List "NCC users" — users who own at least one Network — with their network count and their
 * current Subscription (limits + status), if any. This is what the license UI lists so an admin
 * can pick a user and set their caps.
 */
export async function listNccUsers(): Promise<NccUserRow[]> {
  ensurePortals();

  // Distinct owners + how many networks each owns.
  const ownerRows = (await Network.findAll({
    attributes: ["createdBy", [fn("COUNT", col("id")), "networkCount"]],
    group: ["createdBy"],
    raw: true,
  })) as unknown as { createdBy: number; networkCount: string }[];

  const ownerIds = ownerRows.map((r) => r.createdBy);
  if (ownerIds.length === 0) return [];
  const countById = new Map(ownerIds.map((id, i) => [id, Number(ownerRows[i].networkCount)]));

  const users = await User.findAll({ where: { id: { [Op.in]: ownerIds } } });
  const usersById = new Map(users.map((u) => [u.id, u]));

  const subs = await Subscription.findAll({ where: { userId: { [Op.in]: ownerIds } } });
  // Most-recent subscription per user.
  const subByUser = new Map<number, Subscription>();
  for (const s of subs) {
    const prev = subByUser.get(s.userId);
    if (!prev || s.id > prev.id) subByUser.set(s.userId, s);
  }

  return ownerIds.map((uid) => {
    const u = usersById.get(uid);
    const s = subByUser.get(uid);
    return {
      userId: uid,
      firstName: u?.firstName ?? null,
      lastName: u?.lastName ?? null,
      email: u?.email ?? null,
      organization: u?.organization ?? null,
      networkCount: countById.get(uid) ?? 0,
      subscription: s
        ? {
            id: s.id,
            status: s.status,
            effectiveStatus: effectiveStatus(s),
            planId: s.planId ?? null,
            startDate: s.startDate ?? null,
            expiryDate: s.expiryDate ?? null,
            limits: limitsOf(s),
          }
        : null,
    };
  });
}

/**
 * Set (and if missing, create) the limits / status / expiry on a user's subscription. Upsert so
 * the admin can configure a user who has no subscription row yet. Returns the saved row.
 */
export async function setUserLimits(
  userId: number,
  input: SubscriptionInput,
  actor: string
): Promise<Subscription> {
  ensurePortals();
  if (input.planId !== undefined && input.planId !== null) await getPlan(input.planId);

  let row = await Subscription.findOne({ where: { userId }, order: [["id", "DESC"]] });
  const patch: Record<string, unknown> = { ...pickLimits(input as Record<string, unknown>) };
  for (const k of ["planId", "status", "approvedBy"] as const) {
    if (input[k] !== undefined) patch[k] = input[k];
  }
  if (input.startDate !== undefined)
    patch.startDate = input.startDate ? new Date(input.startDate) : null;
  if (input.expiryDate !== undefined)
    patch.expiryDate = input.expiryDate ? new Date(input.expiryDate) : null;

  if (row) {
    await row.update(patch as never);
    await audit(actor, "subscription.set_limits", String(row.id), { userId });
  } else {
    row = await Subscription.create({
      userId,
      status: (input.status as SubscriptionStatus) ?? "active",
      approvedBy: input.approvedBy ?? actor,
      planId: input.planId ?? null,
      startDate: input.startDate ? new Date(input.startDate) : null,
      expiryDate: input.expiryDate ? new Date(input.expiryDate) : null,
      ...pickLimits(input as Record<string, unknown>),
    });
    await audit(actor, "subscription.create", String(row.id), { userId, via: "set_limits" });
  }
  return row;
}
