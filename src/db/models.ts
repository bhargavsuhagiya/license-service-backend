/**
 * Typed Sequelize models — the four tables from the plan.
 * We use the class + InferAttributes pattern so every column is strongly typed and
 * `Client.create(...)` / `row.status = ...` are checked at compile time.
 */
import {
  DataTypes,
  Model,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
} from "sequelize";
import { sequelize } from "./sequelize.js";
import type { LicensePayload, LicenseStatus } from "../types.js";

/* ------------------------------------------------------------------ clients */
/**
 * clients — who we license to. Company + contact + app details are for OUR records only;
 * none of this is ever written into the signed license payload.
 */
export class Client extends Model<
  InferAttributes<Client>,
  InferCreationAttributes<Client>
> {
  declare id: string;
  declare companyName: string;
  declare companyType: CreationOptional<string | null>;
  declare firstName: CreationOptional<string | null>;
  declare lastName: CreationOptional<string | null>;
  declare email: CreationOptional<string | null>;
  declare phone: CreationOptional<string | null>;
  declare appName: CreationOptional<string | null>;
  declare appLink: CreationOptional<string | null>;
  declare notes: CreationOptional<string | null>;
  /** Lifecycle: a website signup starts 'pending'; admin approval flips it to 'active'. */
  declare status: CreationOptional<ClientStatus>;
  /** Billing tier — website signups default to 'free'. */
  declare tier: CreationOptional<string>;
  /** App identity the client registers (used to bind the SDK license). */
  declare platform: CreationOptional<string | null>;
  declare androidPackageName: CreationOptional<string | null>;
  declare androidCertSha256: CreationOptional<string | null>;
  declare iosBundleId: CreationOptional<string | null>;
  declare iosTeamId: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

export type ClientStatus = "pending" | "active" | "suspended";

Client.init(
  {
    id: { type: DataTypes.STRING, primaryKey: true },
    companyName: { type: DataTypes.STRING, allowNull: false },
    companyType: DataTypes.STRING,
    firstName: DataTypes.STRING,
    lastName: DataTypes.STRING,
    email: DataTypes.STRING,
    phone: DataTypes.STRING,
    appName: DataTypes.STRING,
    appLink: DataTypes.STRING,
    notes: DataTypes.TEXT,
    status: {
      type: DataTypes.ENUM("pending", "active", "suspended"),
      allowNull: false,
      defaultValue: "pending",
    },
    tier: { type: DataTypes.STRING, allowNull: false, defaultValue: "free" },
    platform: DataTypes.STRING,
    androidPackageName: DataTypes.STRING,
    androidCertSha256: DataTypes.STRING,
    iosBundleId: DataTypes.STRING,
    iosTeamId: DataTypes.STRING,
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: "clients" }
);

/* ----------------------------------------------------------------- licenses */
/**
 * licenses — one row per issued license. Stores the terms (payloadJson), the exact signed
 * bytes (licenseString), and a `status` column. Revocation = set status to 'revoked'; the
 * next status check then locks every client holding that license.
 */
export class License extends Model<
  InferAttributes<License>,
  InferCreationAttributes<License>
> {
  declare id: string;
  declare clientId: string;
  declare kid: string;
  declare payloadJson: LicensePayload;
  declare signature: string;
  declare licenseString: string;
  declare status: CreationOptional<LicenseStatus>;
  declare issuedAt: CreationOptional<Date>;
  declare expiresAt: Date;
  declare revokedAt: CreationOptional<Date | null>;
  declare revokeReason: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

License.init(
  {
    id: { type: DataTypes.STRING, primaryKey: true },
    clientId: { type: DataTypes.STRING, allowNull: false },
    kid: { type: DataTypes.STRING, allowNull: false },
    payloadJson: { type: DataTypes.JSONB, allowNull: false },
    signature: { type: DataTypes.TEXT, allowNull: false },
    licenseString: { type: DataTypes.TEXT, allowNull: false },
    status: {
      type: DataTypes.ENUM("active", "revoked", "expired"),
      allowNull: false,
      defaultValue: "active",
    },
    issuedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    revokedAt: DataTypes.DATE,
    revokeReason: DataTypes.STRING,
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: "licenses" }
);

/* -------------------------------------------------------------- signing_keys */
/** signing_keys — the PUBLIC half of every key by kid. The private key is never stored here. */
export class SigningKey extends Model<
  InferAttributes<SigningKey>,
  InferCreationAttributes<SigningKey>
> {
  declare kid: string;
  declare publicKey: string;
  declare active: CreationOptional<boolean>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

SigningKey.init(
  {
    kid: { type: DataTypes.STRING, primaryKey: true },
    publicKey: { type: DataTypes.TEXT, allowNull: false },
    active: { type: DataTypes.BOOLEAN, defaultValue: true },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: "signing_keys" }
);

/* ---------------------------------------------------------------- audit_log */
/** audit_log — who did what, when (issue / renew / revoke / client changes). */
export class AuditLog extends Model<
  InferAttributes<AuditLog>,
  InferCreationAttributes<AuditLog>
> {
  declare id: CreationOptional<number>;
  declare actor: CreationOptional<string | null>;
  declare action: CreationOptional<string | null>;
  declare target: CreationOptional<string | null>;
  declare detail: CreationOptional<Record<string, unknown> | null>;
  declare createdAt: CreationOptional<Date>;
}

AuditLog.init(
  {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    actor: DataTypes.STRING,
    action: DataTypes.STRING,
    target: DataTypes.STRING,
    detail: DataTypes.JSONB,
    createdAt: DataTypes.DATE,
  },
  { sequelize, tableName: "audit_log", updatedAt: false }
);

/* -------------------------------------------------------------------- admins */
/** admins — console users who can log in. Password is stored hashed (scrypt), never plain. */
export class Admin extends Model<
  InferAttributes<Admin>,
  InferCreationAttributes<Admin>
> {
  declare id: string;
  declare email: string;
  declare name: CreationOptional<string | null>;
  declare passwordHash: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Admin.init(
  {
    id: { type: DataTypes.STRING, primaryKey: true },
    email: { type: DataTypes.STRING, allowNull: false, unique: true },
    name: DataTypes.STRING,
    passwordHash: { type: DataTypes.STRING, allowNull: false },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  { sequelize, tableName: "admins" }
);

/* -------------------------------------------------------------- associations */
Client.hasMany(License, { foreignKey: "clientId" });
License.belongsTo(Client, { foreignKey: "clientId" });

/** Best-effort audit write — never let an audit failure break the main operation. */
export async function audit(
  actor: string,
  action: string,
  target: string,
  detail: Record<string, unknown> | null = null
): Promise<void> {
  try {
    await AuditLog.create({ actor, action, target, detail });
  } catch (e) {
    console.error("audit write failed:", (e as Error).message);
  }
}
