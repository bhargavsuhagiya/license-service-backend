/**
 * Admin authentication: create an admin, verify credentials, and issue / verify JWTs.
 * The admin console logs in here and then calls the Admin API with the returned token.
 */
import jwt from "jsonwebtoken";
import { customAlphabet } from "nanoid";
import { Admin } from "../db/models.js";
import { hashPassword, verifyPassword } from "./password.js";
import { HttpError } from "../services/licenseService.js";

const nid = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 10);
const TOKEN_TTL = process.env.JWT_TTL || "12h";

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error("JWT_SECRET is not configured");
  return s;
}

/** Public, token-safe view of an admin (never includes the password hash). */
export interface AdminView {
  id: string;
  email: string;
  name: string | null;
}

/** Payload embedded in the JWT. */
export interface TokenClaims {
  sub: string; // admin id
  email: string;
  name?: string | null;
}

const view = (a: Admin): AdminView => ({ id: a.id, email: a.email, name: a.name });

/** Create (or update the password of) an admin. Used by the create-admin CLI. */
export async function createAdmin(args: {
  email: string;
  password: string;
  name?: string;
}): Promise<AdminView> {
  const email = args.email.trim().toLowerCase();
  if (!email || !args.password) throw new HttpError(400, "email and password are required");
  if (args.password.length < 8) throw new HttpError(400, "password must be at least 8 characters");

  const passwordHash = hashPassword(args.password);
  const existing = await Admin.findOne({ where: { email } });
  if (existing) {
    existing.passwordHash = passwordHash;
    if (args.name) existing.name = args.name;
    await existing.save();
    return view(existing);
  }
  const admin = await Admin.create({
    id: "adm_" + nid(),
    email,
    name: args.name ?? null,
    passwordHash,
  });
  return view(admin);
}

/** Verify email + password, returning a signed JWT and the admin view. */
export async function login(args: {
  email: string;
  password: string;
}): Promise<{ token: string; admin: AdminView }> {
  const email = args.email.trim().toLowerCase();
  const admin = await Admin.findOne({ where: { email } });
  // Same error whether the email is unknown or the password is wrong (no user enumeration).
  if (!admin || !verifyPassword(args.password, admin.passwordHash)) {
    throw new HttpError(401, "invalid email or password");
  }
  const claims: TokenClaims = { sub: admin.id, email: admin.email };
  // `expiresIn` accepts a number (seconds) or a vercel/ms string like "12h"; the env value
  // is a plain string, so we assert the SignOptions type.
  const options = { expiresIn: TOKEN_TTL } as jwt.SignOptions;
  const token = jwt.sign(claims, secret(), options);
  return { token, admin: view(admin) };
}

/** Verify a bearer token; returns the claims or throws a 401. */
export function verifyToken(token: string): TokenClaims {
  try {
    return jwt.verify(token, secret()) as TokenClaims;
  } catch {
    throw new HttpError(401, "invalid or expired token");
  }
}

/** Load the current admin from a token (for GET /auth/me). */
export async function currentAdmin(token: string): Promise<AdminView> {
  const { isKeycloakEnabled, verifyKeycloakToken } = await import("./keycloak.js");
  if (isKeycloakEnabled()) {
    try {
      const claims = await verifyKeycloakToken(token);
      return { id: claims.sub, email: claims.email, name: claims.name ?? null };
    } catch {
      // Fall back to local JWT if configured.
      if (!process.env.JWT_SECRET) {
        throw new HttpError(401, "invalid or expired token");
      }
    }
  }
  const claims = verifyToken(token);
  const admin = await Admin.findByPk(claims.sub);
  if (!admin) throw new HttpError(401, "account no longer exists");
  return view(admin);
}
