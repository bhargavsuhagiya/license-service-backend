/** Entry point: connect DB, ensure schema + active key, then listen. */
import "dotenv/config";
import { createApp } from "./app.js";
import { syncDb, registerActiveSigningKey, connectPortalsDb } from "./db/init.js";

const PORT = Number(process.env.PORT || 4000);

async function main(): Promise<void> {
  try {
    await syncDb();
    await registerActiveSigningKey();
    await connectPortalsDb();
  } catch (e) {
    console.error("Startup failed:", (e as Error).message);
    console.error("Is Postgres running and DATABASE_URL correct? Did you run `npm run keygen`?");
    process.exit(1);
  }
  createApp().listen(PORT, () => {
    console.log(`license-service-backend listening on http://localhost:${PORT}`);
  });
}

void main();
