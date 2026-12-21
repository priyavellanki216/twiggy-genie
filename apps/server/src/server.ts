import "dotenv/config";
import { z } from "zod";
import app from "./app.js";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),

  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  CLIENT_URL: z.url().default("http://localhost:5173"),
});

const env = envSchema.parse(process.env);

const server = app.listen(env.PORT, () => {
  console.log("================================");
  console.log("Twiggy Genie API");
  console.log(`Environment: ${env.NODE_ENV}`);
  console.log(`Port: ${env.PORT}`);
  console.log(`Health: http://localhost:${env.PORT}/api/health`);
  console.log("================================");
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}. Shutting down...`);

  server.close(() => {
    console.log("HTTP server closed.");
    process.exit(0);
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));