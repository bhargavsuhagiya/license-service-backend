/**
 * Keycloak OIDC token verification using JWKS.
 * Verifies bearer access tokens issued by the configured Keycloak realm.
 */
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { HttpError } from "../services/licenseService.js";
import type { TokenClaims } from "./authService.js";

interface JwkKey extends crypto.JsonWebKey {
  kid?: string;
  use?: string;
  alg?: string;
}

interface JwksResponse {
  keys: JwkKey[];
}

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
let cachedKeys: JwkKey[] = [];
let cacheExpiresAt = 0;

function getConfig() {
  const url = (process.env.KEYCLOAK_URL ?? "").replace(/\/+$/, "");
  const realm = process.env.KEYCLOAK_REALM ?? "";
  const clientId = process.env.KEYCLOAK_CLIENT_ID ?? "";
  const clientSecret = process.env.KEYCLOAK_CLIENT_SECRET ?? "";
  return { url, realm, clientId, clientSecret };
}

/** Returns true when Keycloak URL and realm are configured. */
export function isKeycloakEnabled(): boolean {
  const { url, realm } = getConfig();
  return Boolean(url && realm);
}

/** Public Keycloak OIDC configuration for clients (never includes secrets). */
export function getKeycloakPublicConfig() {
  const { url, realm, clientId } = getConfig();
  return {
    enabled: isKeycloakEnabled(),
    url: url || null,
    realm: realm || null,
    clientId: clientId || null,
  };
}

async function fetchJwks(forceRefresh = false): Promise<JwkKey[]> {
  if (!forceRefresh && cachedKeys.length > 0 && Date.now() < cacheExpiresAt) {
    return cachedKeys;
  }
  const { url, realm } = getConfig();
  const jwksUri = `${url}/realms/${encodeURIComponent(realm)}/protocol/openid-connect/certs`;
  const res = await fetch(jwksUri);
  if (!res.ok) {
    throw new Error(`failed to fetch Keycloak JWKS (${res.status})`);
  }
  const body = (await res.json()) as JwksResponse;
  cachedKeys = Array.isArray(body.keys) ? body.keys : [];
  cacheExpiresAt = Date.now() + JWKS_CACHE_TTL_MS;
  return cachedKeys;
}

async function findSigningKey(kid?: string): Promise<JwkKey | undefined> {
  let keys = await fetchJwks(false);
  let match = kid ? keys.find((k) => k.kid === kid) : keys[0];
  if (!match && kid) {
    // Key may have rotated; refresh once before failing.
    keys = await fetchJwks(true);
    match = keys.find((k) => k.kid === kid);
  }
  return match;
}

/** Verify a Keycloak JWT access token and return normalized TokenClaims. */
export async function verifyKeycloakToken(token: string): Promise<TokenClaims> {
  const decoded = jwt.decode(token, { complete: true });
  if (!decoded || typeof decoded === "string") {
    throw new HttpError(401, "invalid or expired token");
  }

  const jwk = await findSigningKey(decoded.header.kid);
  if (!jwk) {
    throw new HttpError(401, "unknown signing key");
  }

  const { url, realm } = getConfig();
  const issuer = `${url}/realms/${encodeURIComponent(realm)}`;
  const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });

  try {
    const payload = jwt.verify(token, publicKey, {
      issuer,
      algorithms: ["RS256", "RS384", "RS512", "ES256", "ES384", "ES512"],
    }) as jwt.JwtPayload;

    const sub = payload.sub;
    if (!sub) {
      throw new HttpError(401, "token missing sub claim");
    }

    const email =
      (typeof payload.email === "string" && payload.email) ||
      (typeof payload.preferred_username === "string" && payload.preferred_username) ||
      sub;
    const name = typeof payload.name === "string" ? payload.name : null;

    return { sub, email, name };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(401, "invalid or expired token");
  }
}
