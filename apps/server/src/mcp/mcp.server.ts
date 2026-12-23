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

import {
  registerPreviewOrderTool,
} from "./tools/preview-order.tool.js";

import {
  registerPlaceOrderTool,
} from "./tools/place-order.tool.js";

import {
  registerTrackOrderTool,
} from "./tools/track-order.tool.js";

import {
  registerCancelOrderTool,
} from "./tools/cancel-order.tool.js";

export function createTwiggyMcpServer(
  session: McpAuthSession
): McpServer {
  if (!session.userId || !session.tokenId) {
    throw new Error(
      "Authenticated MCP session required."
    );
  }

  const server = new McpServer({
    name: "twiggy-genie",
    version: "1.0.0",
  });

  const userId = session.userId;

  // 1. Restaurant discovery
  registerSearchRestaurantsTool(server, userId);

  // 2. Eligible restaurant menu
  registerGetMenuTool(server, userId);

  // 3. Cart additions and edits
  registerAddToCartTool(server, userId);

  // 4. Cart retrieval
  registerViewCartTool(server, userId);

  // 5. Checkout preview
  registerPreviewOrderTool(server, userId);

  // 6. Confirmed order placement
  registerPlaceOrderTool(server, userId);

  // 7. Order tracking
  registerTrackOrderTool(server, userId);

  // 8. Order cancellation
  registerCancelOrderTool(server, userId);

  return server;
}