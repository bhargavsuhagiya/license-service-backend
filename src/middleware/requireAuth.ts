/**
 * Admin API auth: requires a valid JWT issued by POST /auth/login (a real admin account).
 * This replaces the old static shared token — only accounts created via the create-admin
 * CLI can log in and reach the Admin API.
 */
import type { Request, Response, NextFunction } from "express";
import { verifyToken, type TokenClaims } from "../auth/authService.js";
import { isKeycloakEnabled, verifyKeycloakToken } from "../auth/keycloak.js";

/** Express request augmented with the authenticated admin's claims. */
export interface AuthedRequest extends Request {
  admin?: TokenClaims;
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    res.status(401).json({ error: "missing bearer token" });
    return;
  }

  if (isKeycloakEnabled()) {
    try {
      req.admin = await verifyKeycloakToken(token);
      next();
      return;
    } catch {
      // Fall back to local JWT if JWT_SECRET is configured.
      if (!process.env.JWT_SECRET) {
        res.status(401).json({ error: "invalid or expired token" });
        return;
      }
    }
  }

  try {
    req.admin = verifyToken(token);
    next();
  } catch {
    res.status(401).json({ error: "invalid or expired token" });
  }
}
