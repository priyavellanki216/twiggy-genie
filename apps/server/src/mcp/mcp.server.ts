import { McpServer } from "@modelcontextprotocol/server";

import type {
  McpAuthSession,
} from "../middleware/mcp-auth.middleware.js";

import {
  registerSearchRestaurantsTool,
} from "./tools/search-restaurants.tool.js";

import {
  registerGetMenuTool,
} from "./tools/get-menu.tool.js";

import {
  registerAddToCartTool,
} from "./tools/add-to-cart.tool.js";

import {
  registerViewCartTool,
} from "./tools/view-cart.tool.js";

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

  // Restaurant discovery
  registerSearchRestaurantsTool(
    server,
    session.userId
  );

  // Eligible menu retrieval
  registerGetMenuTool(
    server,
    session.userId
  );

  // Cart mutations
  registerAddToCartTool(
    server,
    session.userId
  );

  // Cart retrieval
  registerViewCartTool(
    server,
    session.userId
  );

  return server;
}