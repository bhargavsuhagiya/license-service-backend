/** Create tables + register the active public key, then exit. (`npm run db:init`) */
import "dotenv/config";
import { sequelize } from "../db/sequelize.js";
import { syncDb, registerActiveSigningKey } from "../db/init.js";

try {
  await syncDb();
  await registerActiveSigningKey();
  console.log("✔ database ready");
  await sequelize.close();
  process.exit(0);
} catch (e) {
  console.error("db init failed:", (e as Error).message);
  process.exit(1);
}
