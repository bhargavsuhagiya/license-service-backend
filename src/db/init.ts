/** Database bootstrap: create tables (dev) and register the active public key. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sequelize } from "./sequelize.js";
import { SigningKey } from "./models.js";
import { portalsSequelize, portalsConfigured } from "./portalsSequelize.js";
// Importing the models registers them on the portals connection.
import "./portalsModels.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KEYS_DIR = path.resolve(__dirname, "../../keys");

/**
 * Create tables if missing. For production use migrations; sync() keeps local testing a
 * single command. Set SEQUELIZE_ALTER=1 to evolve the schema in dev.
 */
export async function syncDb(): Promise<void> {
  await sequelize.authenticate();
  await sequelize.sync({ alter: process.env.SEQUELIZE_ALTER === "1" });
  await applySchemaFixups();
}

/**
 * Idempotent schema fixups applied on every boot, independent of sync({alter}). Covers the
 * two evolutions sync() won't do on an existing DB: the new client intake columns, and
 * dropping the legacy `licenses.type` (SDK is the only license kind now). All columns are
 * snake_case because the connection uses `underscored: true`.
 */
async function applySchemaFixups(): Promise<void> {
  await sequelize.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_clients_status') THEN
        CREATE TYPE "enum_clients_status" AS ENUM ('pending','active','suspended');
      END IF;
    END $$;
    ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "status" "enum_clients_status" NOT NULL DEFAULT 'pending';
    ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "tier" VARCHAR(255) NOT NULL DEFAULT 'free';
    ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "platform" VARCHAR(255);
    ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "android_package_name" VARCHAR(255);
    ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "android_cert_sha256" VARCHAR(255);
    ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "ios_bundle_id" VARCHAR(255);
    ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "ios_team_id" VARCHAR(255);
    ALTER TABLE "licenses" DROP COLUMN IF EXISTS "type";
    DROP TYPE IF EXISTS "enum_licenses_type";
  `);
}

/**
 * Connect to the shared portals DB (best-effort). We only authenticate — NEVER sync/alter,
 * since that schema is owned by the portals' own migrations. If it is unreachable or not
 * configured we log and continue; subscription endpoints then return a clear 503.
 */
export async function connectPortalsDb(): Promise<void> {
  if (!portalsConfigured) {
    console.warn("! portals DB not configured (PORTALS_PG* unset) — subscription APIs will 503.");
    return;
  }
  try {
    await portalsSequelize.authenticate();
    console.log("✔ portals DB connected (subscription management)");
  } catch (e) {
    console.warn(`! portals DB connection failed: ${(e as Error).message}`);
  }
}

/**
 * Register the active kid's PUBLIC key into signing_keys (for /.well-known/tg-keys and the
 * dashboard). The private key is never stored in the DB.
 */
export async function registerActiveSigningKey(): Promise<void> {
  const kid = process.env.SIGNING_KID || "tg-2026-01";
  const pubFile = path.join(KEYS_DIR, `${kid}.public.pem`);
  if (!fs.existsSync(pubFile)) {
    console.warn(`! public key ${pubFile} not found — run "npm run keygen" to create it.`);
    return;
  }
  const publicKey = fs.readFileSync(pubFile, "utf8").trim();
  await SigningKey.upsert({ kid, publicKey, active: true });
  console.log(`✔ signing key registered: ${kid}`);
}
