/**
 * Seed a demo client + one SDK license, so the dashboard and the SDK checks have something to
 * work with immediately. (`npm run seed`)
 */
import "dotenv/config";
import { sequelize } from "../db/sequelize.js";
import { syncDb, registerActiveSigningKey } from "../db/init.js";
import { Client } from "../db/models.js";
import { issueLicense } from "../services/licenseService.js";

try {
  await syncDb();
  await registerActiveSigningKey();

  const [client] = await Client.findOrCreate({
    where: { id: "cli_demo" },
    defaults: {
      id: "cli_demo",
      companyName: "Acme Corp",
      companyType: "enterprise",
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@acme.example",
      appName: "Acme Wallet",
      appLink: "https://apps.example/acme-wallet",
    },
  });

  const sdk = await issueLicense({
    clientId: client.id,
    expiresInDays: 90,
    limits: {
      appId: "com.acme.wallet",
      iosTeamId: "AB12CD34EF",
      androidCertSha256: "A1:B2:C3:D4:E5",
      features: ["issuance", "verification"],
    },
    actor: "seed",
  });

  console.log("✔ seeded demo client:", client.id);
  console.log("  SDK      licenseId:", sdk.id);
  console.log("\n--- SDK license.lic ---\n" + sdk.licenseString);

  await sequelize.close();
  process.exit(0);
} catch (e) {
  console.error("seed failed:", (e as Error).message);
  process.exit(1);
}
