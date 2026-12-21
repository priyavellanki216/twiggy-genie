import express from "express";
import cors from "cors";
import helmet from "helmet";

const app = express();

// Apply HTTP security headers.
app.use(helmet());

// Allow browser requests from the configured frontend.
app.use(
  cors({
    origin: process.env.CLIENT_URL ?? "http://localhost:5173",
  })
);

// Parse JSON requests with a size limit.
app.use(express.json({ limit: "100kb" }));

// Application health endpoint.
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    service: "Twiggy Genie API",
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
});

// Handle unknown routes.
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "ROUTE_NOT_FOUND",
      message: "The requested endpoint does not exist.",
    },
  });
});

export default app;