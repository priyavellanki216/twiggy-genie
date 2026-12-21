import { McpServer } from "@modelcontextprotocol/server";

import type {
  McpAuthSession,
} from "../middleware/mcp-auth.middleware.js";

import {
  registerSearchRestaurantsTool,
} from "./tools/search-restaurants.tool.js";

export function createTwiggyMcpServer(
  session: McpAuthSession
): McpServer {
  if (!session.userId || !session.tokenId) {
    throw new Error("Authenticated MCP session required.");
  }

  const server = new McpServer({
    name: "twiggy-genie",
    version: "1.0.0",
  });

  // Register authenticated commerce tools.
  registerSearchRestaurantsTool(
    server,
    session.userId
  );

  return server;
}