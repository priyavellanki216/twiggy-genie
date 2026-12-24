import {
  createMcpHandler,
} from "@modelcontextprotocol/server";

import {
  toNodeHandler,
} from "@modelcontextprotocol/node";

import {
  createMcpExpressApp,
} from "@modelcontextprotocol/express";

import {
  requireMcpAuth,
  type McpAuthSession,
} from "../middleware/mcp-auth.middleware.js";

import {
  createTwiggyMcpServer,
} from "./mcp.server.js";

// =====================================================
// MCP DEPLOYMENT CONFIGURATION
// =====================================================

const isProduction =
  process.env.NODE_ENV === "production";

const allowedHosts = new Set<string>([
  "127.0.0.1",
  "localhost",
]);

const allowedOrigins = new Set<string>([
  "127.0.0.1",
  "localhost",
]);

// Render provides its public hostname automatically.

const renderHostname =
  process.env.RENDER_EXTERNAL_HOSTNAME?.trim();

if (renderHostname) {
  allowedHosts.add(renderHostname);

  allowedOrigins.add(renderHostname);
}

// Support explicitly configured public URLs.

const publicUrl =
  process.env.PUBLIC_BASE_URL ||
  process.env.RENDER_EXTERNAL_URL;

if (publicUrl) {
  const parsedUrl = new URL(publicUrl);

  if (
    isProduction &&
    parsedUrl.protocol !== "https:" &&
    parsedUrl.hostname !== "localhost" &&
    parsedUrl.hostname !== "127.0.0.1"
  ) {
    throw new Error(
      "Public MCP URL must use HTTPS."
    );
  }

  allowedHosts.add(parsedUrl.hostname);

  allowedOrigins.add(parsedUrl.hostname);
}

// Permit configured frontend origin.

if (process.env.CLIENT_URL) {
  const frontendUrl = new URL(
    process.env.CLIENT_URL
  );

  allowedOrigins.add(
    frontendUrl.hostname
  );
}

// =====================================================
// MCP EXPRESS APPLICATION
// =====================================================

export const mcpRouter = createMcpExpressApp({
  host: isProduction
    ? "0.0.0.0"
    : "127.0.0.1",

  allowedHosts: [...allowedHosts],

  allowedOrigins: [...allowedOrigins],
});

mcpRouter.disable("x-powered-by");

// =====================================================
// AUTHENTICATED STREAMABLE HTTP TRANSPORT
// =====================================================

mcpRouter.all(
  "/",

  requireMcpAuth,

  async (req, res, next) => {
    try {
      res.setHeader(
        "Cache-Control",
        "no-store"
      );

      const session = res.locals.mcpAuth as
        | McpAuthSession
        | undefined;

      if (!session) {
        res.status(401).json({
          success: false,

          error: {
            code: "MCP_AUTH_REQUIRED",

            message:
              "MCP authentication is required.",
          },
        });

        return;
      }

      // Create an isolated MCP server for
      // the authenticated customer.

      const handler = createMcpHandler(
        () => createTwiggyMcpServer(session)
      );

      const nodeHandler =
        toNodeHandler(handler);

      // Express has already parsed the JSON body.

      await nodeHandler(
        req,
        res,
        req.body
      );
    } catch (error: unknown) {
      next(error);
    }
  }
);