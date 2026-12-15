/** Sequelize instance. Prefers DATABASE_URL; falls back to discrete DB_* vars. */
import { Sequelize, type Options } from "sequelize";
import "dotenv/config";

const common: Options = {
  dialect: "postgres",
  logging: process.env.SQL_LOG === "1" ? console.log : false,
  define: { underscored: true, freezeTableName: false },
};

export const sequelize = process.env.DATABASE_URL
  ? new Sequelize(process.env.DATABASE_URL, common)
  : new Sequelize(
      process.env.DB_NAME || "license_service",
      process.env.DB_USER || "postgres",
      process.env.DB_PASSWORD || "postgres",
      {
        host: process.env.DB_HOST || "localhost",
        port: Number(process.env.DB_PORT || 5432),
        ...common,
      }
    );
