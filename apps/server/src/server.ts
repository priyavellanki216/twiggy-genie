import "dotenv/config";

import { z } from "zod";

import app from "./app.js";

import { prisma } from "./lib/prisma.js";

import {
  startOrderSimulator,
  stopOrderSimulator,
} from "./modules/orders/order.simulator.js";

const envSchema = z.object({
  PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(4000),

  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  CLIENT_URL: z
    .url()
    .default("http://localhost:5173"),
});

const env = envSchema.parse(process.env);

const server = app.listen(env.PORT, () => {
  console.log("================================");
  console.log("Twiggy Genie API");
  console.log(`Environment: ${env.NODE_ENV}`);
  console.log(`Port: ${env.PORT}`);

  console.log(
    `Health: http://localhost:${env.PORT}/api/health`
  );

  console.log("================================");

  if (env.NODE_ENV !== "test") {
    startOrderSimulator();
  }
});

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  console.log(`Received ${signal}. Shutting down...`);

  stopOrderSimulator();

  server.close(async () => {
    try {
      await prisma.$disconnect();

      console.log("Database connection closed.");
      console.log("HTTP server closed.");

      process.exit(0);
    } catch {
      console.error("Shutdown failed.");

      process.exit(1);
    }
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));