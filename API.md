# License Service — API reference

Base URL (local): `http://localhost:4000`

Three surfaces:
- **Auth API** (`/auth/*`) — login for the dashboard. `POST /auth/login` is public; `GET /auth/me`
  needs the bearer token.
- **Admin API** (`/admin/*`) — used by the dashboard only. Requires a **JWT** obtained from
  `POST /auth/login`, sent as `Authorization: Bearer <token>`. The logged-in admin's email is
  recorded as the audit actor.
- **Client API** (`/*`) — public, read-only. Used by the SDK and the Portals. No auth.

All request/response bodies are JSON.

---

## Health

### `GET /health`
```json
{ "ok": true, "service": "license-service-backend" }
```

---

## Auth API

Admin accounts are created only with the `create-admin` CLI (no public sign-up):
```bash
npm run create-admin -- admin@trustgrid.local "StrongPassword" "Platform Admin"
```

### `POST /auth/login`
```jsonc
// request
{ "email": "admin@trustgrid.local", "password": "StrongPassword" }
// response 200
{
  "token": "eyJhbGciOiJIUzI1NiІ...",           // JWT, expires per JWT_TTL (default 12h)
  "admin": { "id": "adm_...", "email": "admin@trustgrid.local", "name": "Platform Admin" }
}
// response 401  { "error": "invalid email or password" }
```

### `GET /auth/me`
Validates the bearer token and returns the current admin (used by the dashboard on load).
```jsonc
// response 200  { "admin": { "id": "adm_...", "email": "...", "name": "..." } }
// response 401  { "error": "invalid or expired token" }
```

---

## Admin API — Clients

### `GET /admin/clients`
List all clients (newest first).

### `POST /admin/clients`
Create a client. Only `companyName` is required; everything else is optional and is kept for
our records only (never written into a license payload).
```jsonc
// request
{
  "companyName": "Acme Corp",
  "companyType": "enterprise",
  "firstName": "Ada", "lastName": "Lovelace",
  "email": "ada@acme.example", "phone": "+1...",
  "appName": "Acme Wallet", "appLink": "https://apps.example/acme-wallet",
  "notes": "signed 2026 enterprise deal"
}
// response 201
{ "id": "cli_ab12cd34", "companyName": "Acme Corp", ... }
```

### `GET /admin/clients/:id`
One client, including its `Licenses`.

---

## Admin API — Licenses

### `GET /admin/licenses?clientId=<id>`
List licenses (optionally filtered by client). Each row includes `effectiveStatus`
(`active` licenses past expiry report `expired`).

### `POST /admin/licenses`
Issue + sign a license. `limits` depends on `type`.

**SDK license** — bound to one company's app identity (no device cap):
```jsonc
// request
{
  "clientId": "cli_ab12cd34",
  "type": "sdk",
  "expiresInDays": 90,
  "limits": {
    "appId": "com.acme.wallet",          // required
    "iosTeamId": "AB12CD34EF",           // optional
    "androidCertSha256": "A1:B2:...",    // optional
    "features": ["issuance", "verification"]
  }
}
```

**Platform license** — bound to one deployment:
```jsonc
// request
{
  "clientId": "cli_ab12cd34",
  "type": "platform",
  "expiresInDays": 90,
  "limits": {
    "deploymentId": "acme-prod",          // required
    "nccUserLimit": 10,
    "entitlements": {
      "maxNetworks": 5, "maxIssuersPerNetwork": 10,
      "maxVerifiersPerNetwork": 10, "maxServices": 20
    }
  }
}
```

Response (both types) — `license` is the file to hand to the client:
```jsonc
// response 201
{
  "license": "eyJwYXlsb2FkIjp7...",   // the license.lic string (Base64)
  "licenseId": "lic_04cli84zqcv8",
  "payload": { "licenseId": "...", "type": "sdk", "appId": "com.acme.wallet", ... }
}
```

### `GET /admin/licenses/:id`
One license row (+ `effectiveStatus`).

### `POST /admin/licenses/:id/renew`
Issue a fresh license (new id, later expiry) with the same terms.
```jsonc
// request  { "expiresInDays": 90 }    // optional, defaults to 90
// response { "license": "...", "licenseId": "lic_new...", "payload": { ... } }
```

### `POST /admin/licenses/:id/revoke`
Flip status to `revoked`. Every client holding this license locks on its next status check.
```jsonc
// request  { "reason": "payment dispute" }    // optional
// response { "ok": true, "status": "revoked" }
```

---

## Admin API — Audit

### `GET /admin/audit`
Last 200 audit entries (issue / renew / revoke / client changes), newest first.

---

## Client API — public, read-only

### `GET /licenses/:id/status`
The heartbeat. Called by the SDK (periodically) and the Portals (scheduled). Every install of
a company's app calls this with the same `id`, which is why one revoke reaches the whole company.
```jsonc
// response 200
{
  "status": "active" | "revoked" | "expired",
  "expiresAt": 1804757228,   // unix seconds
  "serverTime": 1796981250   // trusted time source for the clock-rollback guard
}
// response 404  { "status": "unknown" }
```

### `GET /.well-known/tg-keys`
Public keys by kid (clients also embed these at build time).
```jsonc
// response 200
{ "tg-2026-01": "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----" }
```

---

## Errors
Errors return `{ "error": "<message>" }` with an appropriate status:
`400` validation, `401` bad credentials / missing or expired token, `404` not found, `500` internal.

## curl quickstart
```bash
# 1. create an admin (one time)
npm run create-admin -- admin@trustgrid.local "StrongPassword" "Platform Admin"

# 2. log in -> grab the JWT
TOKEN=$(curl -s -XPOST localhost:4000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@trustgrid.local","password":"StrongPassword"}' | jq -r .token)

# 3. create a client
CID=$(curl -s -XPOST localhost:4000/admin/clients -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"companyName":"Acme"}' | jq -r .id)

# 4. issue an SDK license
curl -s -XPOST localhost:4000/admin/licenses -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"clientId\":\"$CID\",\"type\":\"sdk\",\"limits\":{\"appId\":\"com.acme.wallet\"}}"

# 5. check status (public, no auth)
curl -s localhost:4000/licenses/<licenseId>/status
```
