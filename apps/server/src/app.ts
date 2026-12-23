import express from "express";
import cors from "cors";
import helmet from "helmet";

import { authRouter } from "./modules/auth/auth.routes.js";
import { evalRouter } from "./modules/eval/eval.routes.js";
import { restaurantRouter } from "./modules/restaurants/restaurant.routes.js";
import { cartRouter } from "./modules/cart/cart.routes.js";
import { profileRouter } from "./modules/profile/profile.routes.js";
import { orderRouter } from "./modules/orders/order.routes.js";
import {
  agentMemoryRouter,
} from "./modules/agent/agent-memory.routes.js";
import { mcpTokenRouter } from "./modules/auth/mcp-token.routes.js";
import { mcpRouter } from "./mcp/mcp.routes.js";
import {
  agentChatRouter,
} from "./modules/agent/agent-chat.routes.js";

const app = express();

app.disable("x-powered-by");

// Security headers
app.use(helmet());

// Frontend access
app.use(
  cors({
    origin: process.env.CLIENT_URL ?? "http://localhost:5173",
  })
);

// JSON request size restriction
app.use(express.json({ limit: "100kb" }));

// Health endpoint
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    service: "Twiggy Genie API",
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
});

// MCP Streamable HTTP endpoint
app.use("/mcp", mcpRouter);

// Authentication endpoints
app.use("/api/auth", authRouter);
app.use("/api/eval", evalRouter);
app.use("/api/restaurants", restaurantRouter);
app.use("/api/cart", cartRouter);
// Genie authenticated AI chat and live tool events
app.use("/api/agent", agentChatRouter);
// Customer conversation history
app.use("/api/conversations", agentMemoryRouter);
app.use("/api", profileRouter);
app.use("/api/orders", orderRouter);
app.use("/api/auth/mcp-token", mcpTokenRouter);


// Unknown endpoint handler
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "ROUTE_NOT_FOUND",
      message: "The requested endpoint does not exist.",
    },
  });
});

// Controlled error responses
const errorHandler: express.ErrorRequestHandler = (
  error,
  _req,
  res,
  next
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error.type === "entity.parse.failed") {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "The request contains invalid JSON.",
      },
    });

    return;
  }

  if (error.type === "entity.too.large") {
    res.status(413).json({
      success: false,
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "The request body is too large.",
      },
    });

    return;
  }

  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred.",
    },
  });
};

app.use(errorHandler);

export default app;