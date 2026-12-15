# license-service-backend

Trustgrid SSI **License Service Backend** — the single authority that generates the Ed25519
key, signs licenses, and tracks their status (issue / renew / revoke).
**TypeScript** + Node + Express + Sequelize + Postgres. Implements
`../LICENSING-IMPLEMENTATION-PLAN.pdf`. Full endpoint reference: **[API.md](./API.md)**.

## What it does
- **Signs** SDK + platform licenses with an Ed25519 private key (never leaves this service).
- **Auth API** — admin login (`POST /auth/login` → JWT). Accounts come from the `create-admin` CLI; no public sign-up.
- **Admin API** (admin JWT) for the dashboard: clients + licenses (issue/renew/revoke/list) + audit.
- **Client API** (public, read-only) for the SDK and Portals: `GET /licenses/:id/status` (the heartbeat) + `GET /.well-known/tg-keys`.
- **Subscriptions** (admin JWT) — the portal-side replacement for platform licenses. Portals are now gated by subscription, managed centrally from here against the shared portals DB.

## Subscriptions (portals)
Portals no longer carry a license file. Instead this service connects to the shared **portals DB**
(the `trustgrid` database — set `PORTALS_PG*` in `.env`, copied from tg-super-admin's `PG*`) and
manages subscriptions centrally. Both the plan catalog (`SubscriptionPlan`) and the subscriptions
themselves (`Subscription`, one row per subscriber `userId` → plan) are **existing tables in that
shared DB** — this service only reads/writes them and **never** creates tables or runs
`sync`/`alter` against that schema.

- **Plans** (admin): `GET|POST /admin/subscription-plans`, `GET|PUT|DELETE /admin/subscription-plans/:id`
- **Subscriptions** (admin): `GET|POST /admin/subscriptions` (filter `?userId=`/`?status=`), `GET|PATCH|DELETE /admin/subscriptions/:id`, `POST /admin/subscriptions/:id/cancel` (sets status `suspended`)
- **Gating** (public): `GET /subscriptions/status?userId=<id>` → `{ active, status, accountLimit, plan.entitlements, expiryDate }` — a portal calls this to decide whether it may serve traffic. `status` is one of `active | suspended | expired | pending | none`.

## Why TypeScript
The license **payload shape**, the **`SigningAdapter`** interface, and the **`verifyLicense`**
function are shared with the SDK and the Portals. Typing them once means a mismatch in a
client is a compile error here, not a runtime failure on a user's device.

## Run it locally
```bash
cp .env.example .env         # then set DATABASE_URL to your Postgres
npm install
npm run keygen               # generates keys/<kid>.private.pem + prints the PUBLIC key
createdb license_service     # or create the DB your DATABASE_URL points at
npm run seed                 # tables + a demo client + one SDK & one platform license
npm run create-admin -- bhargavs@trustgrid.com "Ba@265482" "Platform Admin"
npm run dev                  # http://localhost:4000  (tsx watch)
```
> Homebrew Postgres: the superuser is your macOS username, so
> `DATABASE_URL=postgres://$USER@localhost:5432/license_service`.

### Creating the login account
The dashboard has **no sign-up** — you seed the first admin from the CLI:
```bash
npm run create-admin -- <email> <password> ["Full Name"]
# or with env vars:
ADMIN_EMAIL=a@b.com ADMIN_PASSWORD=secret ADMIN_NAME="Ada" npm run create-admin
```
Re-running with an existing email **resets that admin's password**. Passwords are stored
hashed (scrypt); login returns a JWT signed with `JWT_SECRET` (set a long random value in prod).

### Scripts
| Script | What it does |
|---|---|
| `npm run dev` | run with hot reload (`tsx watch`) |
| `npm run build` | type-check + emit JS to `dist/` (`tsc`) |
| `npm start` | run the compiled build (`node dist/server.js`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run keygen` | generate an Ed25519 key pair for `SIGNING_KID` |
| `npm run db:init` | create tables + register the active public key |
| `npm run seed` | demo client + an SDK and a platform license |
| `npm run create-admin` | create / reset a console login account |

## The license file
`license.lic` = `Base64( JSON{ payload, signature, kid } )`. The **payload** holds the terms;
the **signature** is Ed25519 over the canonical-JSON bytes of the payload; **kid** selects the key.
Verification is offline (`src/crypto/license.ts` → `verifyLicense`) — the SAME function the SDK
and Portals use. The signing key is swappable behind `src/crypto/signer.ts` (SigningAdapter).

## Project layout
```
src/
  types.ts                 shared license types (payload, SigningAdapter, VerifyResult)
  crypto/
    canonicalJson.ts       deterministic serialization (shared with clients)
    license.ts             buildLicense / verifyLicense / extractSignature
    signer.ts              SigningAdapter seam + LocalKeySigner + loadSigner()
  db/
    sequelize.ts           connection
    models.ts              Client, License, SigningKey, AuditLog (typed)
    init.ts                syncDb() + registerActiveSigningKey()
  services/licenseService.ts   issue / renew / revoke / effectiveStatus
  auth/
    password.ts            scrypt hash / verify (no native dep)
    authService.ts         createAdmin / login / JWT issue + verify
  middleware/requireAuth.ts    admin-JWT auth for the Admin API
  routes/
    auth.ts                login + me
    admin.ts               console-only endpoints
    client.ts              public status + keys
  app.ts                   express wiring + error handler
  server.ts                entry point
  scripts/                 generateKey / initDb / seed / createAdmin
```

## Key handling
`npm run keygen` writes the private key to `keys/` (gitignored, never commit). In real
deployments load `SIGNING_PRIVATE_KEY` from a secrets manager. The **public** key is printed
for embedding in the SDK and the Portals.

## Environment variables
| Var | Purpose |
|---|---|
| `PORT` | HTTP port (default 4000) |
| `JWT_SECRET` | secret used to sign admin session tokens (**set a long random value in prod**) |
| `JWT_TTL` | admin token lifetime (default `12h`) |
| `DASHBOARD_ORIGIN` | allowed CORS origin(s), comma-separated |
| `DATABASE_URL` | Postgres connection string (or use `DB_*`) |
| `SIGNING_KID` | active key id (default `tg-2026-01`) |
| `SIGNING_PRIVATE_KEY` | PEM of the private key (else read from `keys/`) |
