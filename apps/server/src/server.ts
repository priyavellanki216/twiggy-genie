import "dotenv/config";

import { z } from "zod";

import app from "./app.js";

import {
  prisma,
} from "./lib/prisma.js";

import {
  startOrderSimulator,
  stopOrderSimulator,
} from "./modules/orders/order.simulator.js";

// =====================================================
// ENVIRONMENT VALIDATION
// =====================================================

const envSchema = z.object({
  PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(4000),

  NODE_ENV: z
    .enum([
      "development",
      "production",
      "test",
    ])
    .default("development"),

  CLIENT_URL: z.url().optional(),

  RENDER_EXTERNAL_URL: z.url().optional(),

  DATABASE_URL: z.string().min(1),
});

const env = envSchema.parse(process.env);

const isProduction =
  env.NODE_ENV === "production";

const host = isProduction
  ? "0.0.0.0"
  : "127.0.0.1";

// =====================================================
// START HTTP SERVER
// =====================================================

const server = app.listen(
  env.PORT,
  host,
  () => {
    console.log(
      "================================"
    );

    console.log("Twiggy Genie");

    console.log(
      `Environment: ${env.NODE_ENV}`
    );

    console.log(
      `Host: ${host}`
    );

    console.log(
      `Port: ${env.PORT}`
    );

    console.log(
      "Health endpoint: /api/health"
    );

    console.log(
      "MCP endpoint: /mcp"
    );

    console.log(
      "Evaluation endpoint: /api/eval/token"
    );

    if (isProduction) {
      console.log(
        "Production frontend enabled."
      );
    }

    console.log(
      "================================"
    );

    if (env.NODE_ENV !== "test") {
      startOrderSimulator();
    }
  }
);

// =====================================================
// SERVER STARTUP ERRORS
// =====================================================

server.on("error", (error: NodeJS.ErrnoException) => {
  console.error(
    "HTTP server startup failed:",
    error.code ?? "UNKNOWN"
  );

  process.exitCode = 1;
});

// =====================================================
// GRACEFUL SHUTDOWN
// =====================================================

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  console.log(
    `Received ${signal}. Shutting down...`
  );

  stopOrderSimulator();

  const shutdownTimeout = setTimeout(
    () => {
      console.error(
        "Graceful shutdown timed out."
      );

      process.exit(1);
    },
    25000
  );

  shutdownTimeout.unref();

  server.close(async () => {
    try {
      await prisma.$disconnect();

      clearTimeout(shutdownTimeout);

      console.log(
        "Database connection closed."
      );

      console.log(
        "HTTP server closed."
      );

      process.exit(0);
    } catch {
      console.error(
        "Server shutdown failed."
      );

      process.exit(1);
    }
  });
}

process.once(
  "SIGINT",
  () => shutdown("SIGINT")
);

process.once(
  "SIGTERM",
  () => shutdown("SIGTERM")
);