/** Auth routes: config + login (public) + me (bearer token). */
import { Router } from "express";
import { login, currentAdmin } from "../auth/authService.js";
import { getKeycloakPublicConfig } from "../auth/keycloak.js";

const router = Router();

/** GET /auth/config -> public Keycloak OIDC configuration for the dashboard. */
router.get("/config", (_req, res) => {
  res.json({ keycloak: getKeycloakPublicConfig() });
});

/** POST /auth/login { email, password } -> { token, admin }. */
router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      res.status(400).json({ error: "email and password are required" });
      return;
    }
    const result = await login({ email, password });
    res.json(result);
  } catch (e) {
    next(e);
  }
});

/** GET /auth/me -> the admin for the supplied bearer token (used to validate a session). */
router.get("/me", async (req, res, next) => {
  try {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) {
      res.status(401).json({ error: "missing bearer token" });
      return;
    }
    res.json({ admin: await currentAdmin(token) });
  } catch (e) {
    next(e);
  }
});

export default router;
