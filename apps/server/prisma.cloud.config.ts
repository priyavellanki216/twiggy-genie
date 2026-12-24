import { config } from "dotenv";

import {
  defineConfig,
} from "prisma/config";

// Load cloud credentials separately.

config({
  path: ".env.cloud",
  quiet: true,
  override: true,
});

const connectionString =
  process.env.CLOUD_DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "CLOUD_DATABASE_URL is missing."
  );
}

const databaseUrl = new URL(
  connectionString
);

// Prevent accidental local migrations.

if (
  !databaseUrl.hostname.endsWith(
    ".neon.tech"
  )
) {
  throw new Error(
    "Expected a Neon database hostname."
  );
}

// Migrations require a direct connection.

if (
  databaseUrl.hostname.includes("-pooler.")
) {
  throw new Error(
    "Use a direct Neon connection."
  );
}

if (
  databaseUrl.pathname !== "/neondb"
) {
  throw new Error(
    "Unexpected cloud database."
  );
}

if (
  databaseUrl.username !== "neondb_owner"
) {
  throw new Error(
    "Expected the Neon database owner."
  );
}

if (
  databaseUrl.searchParams.get("sslmode")
    !== "verify-full"
) {
  throw new Error(
    "Full TLS verification is required."
  );
}

export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations",
  },

  datasource: {
    url: databaseUrl.toString(),
  },
});