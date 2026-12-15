/**
 * Create (or reset the password of) a console admin — the ONLY way an account that can log in
 * gets into the system. There is no public sign-up.
 *
 * Usage:
 *   npm run create-admin -- <email> <password> ["Full Name"]
 *   # or via env:
 *   ADMIN_EMAIL=a@b.com ADMIN_PASSWORD=secret ADMIN_NAME="Ada" npm run create-admin
 */
import "dotenv/config";
import { sequelize } from "../db/sequelize.js";
import { syncDb } from "../db/init.js";
import { createAdmin } from "../auth/authService.js";

const [, , emailArg, passwordArg, ...nameParts] = process.argv;

const email = emailArg || process.env.ADMIN_EMAIL;
const password = passwordArg || process.env.ADMIN_PASSWORD;
const name = (nameParts.join(" ") || process.env.ADMIN_NAME || "").trim() || undefined;

if (!email || !password) {
  console.error('Usage: npm run create-admin -- <email> <password> ["Full Name"]');
  console.error("   or: ADMIN_EMAIL=.. ADMIN_PASSWORD=.. [ADMIN_NAME=..] npm run create-admin");
  process.exit(1);
}

try {
  await syncDb();
  const admin = await createAdmin({ email, password, name });
  console.log(`✔ admin ready: ${admin.email}${admin.name ? ` (${admin.name})` : ""}`);
  console.log("  You can now log in to the dashboard with these credentials.");
  await sequelize.close();
  process.exit(0);
} catch (e) {
  console.error("create-admin failed:", (e as Error).message);
  process.exit(1);
}
