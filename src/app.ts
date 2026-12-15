/** Express app wiring: middleware, routes, and a central error handler. */
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import morgan from "morgan";
import adminRoutes from "./routes/admin.js";
import subscriptionRoutes from "./routes/subscriptions.js";
import clientRoutes from "./routes/client.js";
import publicRoutes from "./routes/public.js";
import authRoutes from "./routes/auth.js";
import { HttpError } from "./services/licenseService.js";

export function createApp(): express.Express {
  const app = express();

  app.use(express.json({ limit: "256kb" }));
  app.use(morgan("dev"));
  app.use(cors({ origin: process.env.DASHBOARD_ORIGIN?.split(",") ?? "*" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "license-service-backend" });
  });

  app.use("/auth", authRoutes); // login + me (public login, token for /me)
  app.use("/admin", adminRoutes); // console only (admin JWT): clients + licenses + audit
  app.use("/admin", subscriptionRoutes); // console only (admin JWT): subscription plans + subs
  app.use("/public", publicRoutes); // website intake (shared-secret header), creates pending clients
  app.use("/", clientRoutes); // public, read-only (license status, subscription status, keys)

  // Central error handler. Known HttpErrors carry a status; everything else is a 500.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: (err as Error).message || "internal error" });
  });

  return app;
}
