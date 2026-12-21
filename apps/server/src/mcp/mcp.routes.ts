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

// Local development configuration.
// Public deployment hosts will be configured separately.
export const mcpRouter = createMcpExpressApp({
  host: "127.0.0.1",
});

mcpRouter.disable("x-powered-by");

mcpRouter.all(
  "/",
  requireMcpAuth,
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    const session = res.locals.mcpAuth as
      | McpAuthSession
      | undefined;

    if (!session) {
      res.status(401).json({
        success: false,
        error: {
          code: "MCP_AUTH_REQUIRED",
          message: "MCP authentication is required.",
        },
      });

      return;
    }

    // Bind this request's verified identity to its MCP server.
    const handler = createMcpHandler(() =>
      createTwiggyMcpServer(session)
    );

    const nodeHandler = toNodeHandler(handler);

    // Express has already parsed the JSON body.
    await nodeHandler(req, res, req.body);
  }
);