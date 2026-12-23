import type {
  McpServer,
} from "@modelcontextprotocol/server";

import {
  placeOrder,
  OrderError,
} from "../../modules/orders/order.service.js";

import {
  CartError,
} from "../../modules/cart/cart.service.js";

import {
  mcpPlaceOrderInputSchema,
  mcpPlaceOrderOutputSchema,
} from "../schemas/order.schema.js";

function placementError(
  code: string,
  message: string
) {
  return {
    isError: true as const,

    content: [
      {
        type: "text" as const,

        text: JSON.stringify({
          code,
          message,
        }),
      },
    ],
  };
}

export function registerPlaceOrderTool(
  server: McpServer,
  userId: string
): void {
  server.registerTool(
    "place_order",
    {
      title: "Place a confirmed Twiggy order",

      description:
        "Place an order using a valid confirmation ID from " +
        "preview_order. Call only after showing the preview " +
        "and receiving explicit customer approval. " +
        "For orders above INR 2000, the first call returns " +
        "SECOND_CONFIRMATION_REQUIRED without placing an order. " +
        "Ask the customer to confirm again and wait for a " +
        "separate affirmative response. Then supply both the " +
        "original confirmationId and the secondApprovalId. " +
        "Never assume approval. Never fabricate confirmation IDs. " +
        "Do not automatically retry uncertain placement results. " +
        "Report success only when orderPlaced is true.",

      inputSchema: mcpPlaceOrderInputSchema,

      outputSchema: mcpPlaceOrderOutputSchema,

      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },

    async (input) => {
      try {
        const result = await placeOrder(
          userId,
          input
        );

        // Serialize dates explicitly for MCP responses.
        const response =
          result.status === "SECOND_CONFIRMATION_REQUIRED"
            ? {
                status: result.status,

                orderPlaced: result.orderPlaced,

                secondApprovalId:
                  result.secondApprovalId,

                totalAmount: result.totalAmount,

                expiresAt:
                  result.expiresAt.toISOString(),

                message: result.message,
              }
            : {
                status: result.status,

                orderPlaced: result.orderPlaced,

                order: {
                  ...result.order,

                  placedAt:
                    result.order.placedAt.toISOString(),
                },

                message: result.message,
              };

        const validated =
          mcpPlaceOrderOutputSchema.safeParse(
            response
          );

        if (!validated.success) {
          return placementError(
            "ORDER_RESULT_UNCERTAIN",
            "The order result could not be verified. Check order history before retrying."
          );
        }

        const data = validated.data;

        return {
          content: [
            {
              type: "text" as const,

              text: JSON.stringify(data),
            },
          ],

          structuredContent: data,
        };
      } catch (error: unknown) {
        if (
          error instanceof OrderError ||
          error instanceof CartError
        ) {
          return placementError(
            error.code,
            error.message
          );
        }

        return placementError(
          "ORDER_RESULT_UNCERTAIN",
          "Unable to confirm the order result. Check order history before retrying."
        );
      }
    }
  );
}