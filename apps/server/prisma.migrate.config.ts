import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({
  path: ".env.migrate",
  quiet: true,
});

const password = process.env.MIGRATION_PASSWORD;

if (!password) {
  throw new Error("MIGRATION_PASSWORD is missing.");
}

const databaseUrl = new URL(
  "postgresql://twiggy_migrator@127.0.0.1:5433/twiggy_genie"
);

databaseUrl.password = password;

const shadowDatabaseUrl = new URL(databaseUrl);

shadowDatabaseUrl.pathname = "/twiggy_genie_shadow";

export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations",
  },

  datasource: {
    url: databaseUrl.toString(),
    shadowDatabaseUrl: shadowDatabaseUrl.toString(),
  },
});