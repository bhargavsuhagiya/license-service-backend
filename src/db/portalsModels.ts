/**
 * Models that live in the shared "portals" database. These map EXISTING tables (owned by the
 * portals' own migrations) — column names mirror those tables exactly. We never sync() these.
 */
import {
  DataTypes,
  Model,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
} from "sequelize";
import { portalsSequelize } from "./portalsSequelize.js";

/* -------------------------------------------------------- SubscriptionPlan */
/**
 * SubscriptionPlan — the subscription catalog that already exists in the shared DB
 * (database-setup/models/subscriptionPlanModel.js). This is the "subscription table" the
 * portals use; license-service-backend now manages it centrally.
 */
export class SubscriptionPlan extends Model<
  InferAttributes<SubscriptionPlan>,
  InferCreationAttributes<SubscriptionPlan>
> {
  declare id: CreationOptional<number>;
  declare name: string;
  declare label: CreationOptional<string | null>;
  declare amount: number;
  declare issuer_amount: CreationOptional<number | null>;
  declare verifier_amount: CreationOptional<number | null>;
  declare active: CreationOptional<boolean>;
  declare prices: CreationOptional<string | null>;
  declare amountPrefix: CreationOptional<string | null>;
  declare interval: CreationOptional<number | null>;
  declare currencyPrefix: CreationOptional<string | null>;
  declare currencySuffix: CreationOptional<string | null>;
  declare action: CreationOptional<"A" | "B" | "C" | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

SubscriptionPlan.init(
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.TEXT, allowNull: false },
    label: DataTypes.TEXT,
    amount: { type: DataTypes.INTEGER, allowNull: false },
    issuer_amount: DataTypes.INTEGER,
    verifier_amount: DataTypes.INTEGER,
    active: { type: DataTypes.BOOLEAN, defaultValue: false },
    prices: DataTypes.TEXT,
    amountPrefix: DataTypes.TEXT,
    interval: DataTypes.INTEGER,
    currencyPrefix: DataTypes.TEXT,
    currencySuffix: DataTypes.TEXT,
    action: DataTypes.ENUM("A", "B", "C"),
    createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  },
  {
    sequelize: portalsSequelize,
    tableName: "SubscriptionPlan",
    freezeTableName: true,
    timestamps: true,
  }
);

/* ------------------------------------------------------------- Subscription */
/**
 * Subscription — the EXISTING per-user subscription table in the shared portals DB. One row
 * per subscriber (userId), optionally tied to a SubscriptionPlan (planId). We manage these
 * rows centrally; we never change the table's shape.
 *   status: active | suspended | expired | pending
 */
export type SubscriptionStatus = "active" | "suspended" | "expired" | "pending";

/**
 * The per-feature caps on a Subscription (added by database-setup migration
 * 20261201000001-subscription-limits). This list is the single source of truth for which
 * fields the limits APIs accept / return. Defaults mirror the migration's product defaults.
 */
export const LIMIT_FIELDS = [
  "maxNccSubusers",
  "maxNetworks",
  "maxIssuersPerNetwork",
  "maxVerifiersPerNetwork",
  "maxServicesPerIssuer",
  "maxClaimsPerVerifier",
  "maxDidsPerNetwork",
] as const;

export type LimitField = (typeof LIMIT_FIELDS)[number];

export class Subscription extends Model<
  InferAttributes<Subscription>,
  InferCreationAttributes<Subscription>
> {
  declare id: CreationOptional<number>;
  declare userId: number;
  declare startDate: CreationOptional<Date | null>;
  declare expiryDate: CreationOptional<Date | null>;
  declare status: CreationOptional<SubscriptionStatus>;
  declare planId: CreationOptional<number | null>;
  declare approvedBy: CreationOptional<string | null>;
  declare maxNccSubusers: CreationOptional<number>;
  declare maxNetworks: CreationOptional<number>;
  declare maxIssuersPerNetwork: CreationOptional<number>;
  declare maxVerifiersPerNetwork: CreationOptional<number>;
  declare maxServicesPerIssuer: CreationOptional<number>;
  declare maxClaimsPerVerifier: CreationOptional<number>;
  declare maxDidsPerNetwork: CreationOptional<number>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Subscription.init(
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    startDate: DataTypes.DATE,
    expiryDate: DataTypes.DATE,
    status: {
      type: DataTypes.ENUM("active", "suspended", "expired", "pending"),
      defaultValue: "pending",
    },
    planId: DataTypes.INTEGER,
    approvedBy: DataTypes.TEXT,
    maxNccSubusers: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    maxNetworks: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },
    maxIssuersPerNetwork: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    maxVerifiersPerNetwork: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    maxServicesPerIssuer: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 20 },
    maxClaimsPerVerifier: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 100 },
    maxDidsPerNetwork: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 100000 },
    createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  },
  {
    sequelize: portalsSequelize,
    tableName: "Subscription",
    freezeTableName: true,
    timestamps: true,
  }
);

/* --------------------------------------------------------------- User / Network */
/**
 * Read-only mappings of the shared User and Network tables, used to list "NCC users"
 * (network owners) and their network counts. We never write these.
 */
export class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<number>;
  declare firstName: CreationOptional<string | null>;
  declare lastName: CreationOptional<string | null>;
  declare email: CreationOptional<string | null>;
  declare organization: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

User.init(
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    firstName: DataTypes.TEXT,
    lastName: DataTypes.TEXT,
    email: DataTypes.TEXT,
    organization: DataTypes.TEXT,
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize: portalsSequelize, tableName: "User", freezeTableName: true, timestamps: true }
);

export class Network extends Model<InferAttributes<Network>, InferCreationAttributes<Network>> {
  declare id: CreationOptional<number>;
  declare createdBy: number;
  declare name: CreationOptional<string | null>;
  declare networkStatus: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Network.init(
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    createdBy: { type: DataTypes.INTEGER, allowNull: false },
    name: DataTypes.TEXT,
    networkStatus: DataTypes.TEXT,
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize: portalsSequelize, tableName: "Network", freezeTableName: true, timestamps: true }
);
