import express from "express";
import cors from "cors";
import helmet from "helmet";

import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { join } from "node:path";

import {
  authRouter,
} from "./modules/auth/auth.routes.js";

import {
  evalRouter,
} from "./modules/eval/eval.routes.js";

import {
  restaurantRouter,
} from "./modules/restaurants/restaurant.routes.js";

import {
  cartRouter,
} from "./modules/cart/cart.routes.js";

import {
  profileRouter,
} from "./modules/profile/profile.routes.js";

import {
  orderRouter,
} from "./modules/orders/order.routes.js";

import {
  agentMemoryRouter,
} from "./modules/agent/agent-memory.routes.js";

import {
  mcpTokenRouter,
} from "./modules/auth/mcp-token.routes.js";

import {
  mcpRouter,
} from "./mcp/mcp.routes.js";

import {
  agentChatRouter,
} from "./modules/agent/agent-chat.routes.js";

const app = express();

const isProduction =
  process.env.NODE_ENV === "production";

const clientUrl =
  process.env.CLIENT_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  "http://localhost:5173";

// =====================================================
// APPLICATION SECURITY
// =====================================================

// Trust the immediate reverse proxy when deployed on Render.
if (
  isProduction &&
  process.env.RENDER === "true"
) {
  app.set("trust proxy", 1);
}

// Disable Express framework identification.
app.disable("x-powered-by");

// Apply HTTP security headers.
app.use(helmet());

// =====================================================
// FRONTEND ACCESS
// =====================================================

app.use(
  cors({
    origin: new URL(clientUrl).origin,
  })
);

// =====================================================
// REQUEST BODY LIMIT
// =====================================================

app.use(
  express.json({
    limit: "100kb",
  })
);

// =====================================================
// HEALTH CHECK
// =====================================================

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    service: "Twiggy Genie API",
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
});

// =====================================================
// MCP STREAMABLE HTTP
// =====================================================

app.use("/mcp", mcpRouter);

// =====================================================
// AUTHENTICATION
// =====================================================

app.use("/api/auth", authRouter);

app.use(
  "/api/auth/mcp-token",
  mcpTokenRouter
);

// =====================================================
// OFFICIAL EVALUATION ENDPOINT
// =====================================================

app.use("/api/eval", evalRouter);

// =====================================================
// COMMERCE ENDPOINTS
// =====================================================

app.use(
  "/api/restaurants",
  restaurantRouter
);

app.use("/api/cart", cartRouter);

app.use("/api/orders", orderRouter);

// =====================================================
// GENIE AGENT AND CONVERSATION MEMORY
// =====================================================

app.use("/api/agent", agentChatRouter);

app.use(
  "/api/conversations",
  agentMemoryRouter
);

app.use("/api", profileRouter);

// =====================================================
// PRODUCTION REACT FRONTEND
// =====================================================

if (isProduction) {
  const webDistPath = fileURLToPath(
    new URL("../../web/dist/", import.meta.url)
  );

  const indexFile = join(
    webDistPath,
    "index.html"
  );

  if (!existsSync(indexFile)) {
    throw new Error(
      "Frontend build missing. Run npm run build:web."
    );
  }

  // Serve compiled React assets.

  app.use(
    express.static(webDistPath, {
      index: false,
      dotfiles: "deny",
    })
  );

  // Serve React for browser navigation.
  // Keep API and MCP endpoints separate.

  app.get(
    /.*/,
    (req, res, next) => {
      if (
        /^\/(?:api|mcp)(?:\/|$)/i.test(
          req.path
        )
      ) {
        next();
        return;
      }

      if (
        !req.accepts("html") ||
        req.path.startsWith("/assets/")
      ) {
        next();
        return;
      }

      res.setHeader(
        "Cache-Control",
        "no-cache"
      );

      res.sendFile(indexFile);
    }
  );
}

// =====================================================
// UNKNOWN ENDPOINT HANDLER
// =====================================================

app.use((_req, res) => {
  res.status(404).json({
    success: false,

    error: {
      code: "ROUTE_NOT_FOUND",

      message:
        "The requested endpoint does not exist.",
    },
  });
});

// =====================================================
// CONTROLLED ERROR RESPONSES
// =====================================================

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

  if (error?.type === "entity.parse.failed") {
    res.status(400).json({
      success: false,

      error: {
        code: "INVALID_JSON",

        message:
          "The request contains invalid JSON.",
      },
    });

    return;
  }

  if (error?.type === "entity.too.large") {
    res.status(413).json({
      success: false,

      error: {
        code: "PAYLOAD_TOO_LARGE",

        message:
          "The request body is too large.",
      },
    });

    return;
  }

  res.status(500).json({
    success: false,

    error: {
      code: "INTERNAL_ERROR",

      message:
        "An unexpected error occurred.",
    },
  });
};

app.use(errorHandler);

export default app;