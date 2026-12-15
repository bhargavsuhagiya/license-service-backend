/**
 * Second Sequelize connection: the shared "portals" database (the same `trustgrid` DB the
 * portals + tg-super-admin use). We connect here to manage subscriptions centrally.
 *
 * IMPORTANT: this connection is used read/write against EXISTING tables only. We never call
 * sync()/alter on it — the portals DB schema is owned by its own migrations, not by us.
 *
 * Config (copied from tg-super-admin-backend's PG* vars, prefixed PORTALS_):
 *   PORTALS_PGHOST, PORTALS_PGDATABASE, PORTALS_PGUSER, PORTALS_PGPASSWORD
 *   PORTALS_PGPORT   (default 5432)
 *   PORTALS_PGSSL    ("false" to disable TLS; default on, rejectUnauthorized:false like the portals)
 */
import { Sequelize, type Options } from "sequelize";
import "dotenv/config";

const host = process.env.PORTALS_PGHOST ?? "";
const database = process.env.PORTALS_PGDATABASE ?? "";
const user = process.env.PORTALS_PGUSER ?? "";
const password = process.env.PORTALS_PGPASSWORD ?? "";
const port = Number(process.env.PORTALS_PGPORT) || 5432;
const useSsl = (process.env.PORTALS_PGSSL ?? "true").toLowerCase() !== "false";

/** True only when the minimum connection details are present. */
export const portalsConfigured = Boolean(host && database && user);

const options: Options = {
  host,
  port,
  dialect: "postgres",
  logging: process.env.SQL_LOG === "1" ? console.log : false,
  define: { freezeTableName: true, timestamps: true },
  ...(useSsl
    ? { dialectOptions: { ssl: { require: true, rejectUnauthorized: false } } }
    : {}),
};

/**
 * The portals-DB connection. If PORTALS_* is not configured we still build an instance so
 * imports don't crash, but `portalsConfigured` is false and callers should surface a clear
 * 503 rather than attempt a query.
 */
export const portalsSequelize = new Sequelize(database, user, password, options);
