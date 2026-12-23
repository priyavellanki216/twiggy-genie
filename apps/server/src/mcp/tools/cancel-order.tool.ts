import type {
  McpServer,
} from "@modelcontextprotocol/server";

import {
  cancelOrder,
  OrderError,
} from "../../modules/orders/order.service.js";

import {
  mcpCancelOrderInputSchema,
  mcpCancelOrderOutputSchema,
} from "../schemas/order.schema.js";

function cancellationError(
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

export function registerCancelOrderTool(
  server: McpServer,
  userId: string
): void {
  server.registerTool(
    "cancel_order",
    {
      title: "Cancel a Twiggy order",

      description:
        "Cancel an order belonging to the authenticated customer. " +
        "Call only when the customer explicitly requests cancellation " +
        "of a clearly identified order. " +
        "If the intended order is ambiguous, ask a clarifying question. " +
        "Use track_order to check the current cancellation eligibility. " +
        "Orders can be cancelled only while PLACED or ACCEPTED. " +
        "Never claim cancellation succeeded unless the returned " +
        "status is CANCELLED. " +
        "If the outcome is uncertain, call track_order before retrying.",

      inputSchema: mcpCancelOrderInputSchema,

      outputSchema: mcpCancelOrderOutputSchema,

      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },

    async ({ orderId, reason }) => {
      try {
        const result = await cancelOrder(
          userId,
          orderId,
          reason
        );

        const validated =
          mcpCancelOrderOutputSchema.safeParse({
            orderId: result.orderId,

            status: result.status,

            cancelledAt:
              result.cancelledAt.toISOString(),

            message: result.message,
          });

        if (!validated.success) {
          return cancellationError(
            "CANCELLATION_RESULT_UNCERTAIN",
            "Cancellation result could not be verified. Track the order before retrying."
          );
        }

        const data = validated.data;

        if (data.orderId !== orderId) {
          return cancellationError(
            "CANCELLATION_RESULT_UNCERTAIN",
            "The cancelled order could not be verified. Track the order before retrying."
          );
        }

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
        if (error instanceof OrderError) {
          return cancellationError(
            error.code,
            error.message
          );
        }

        return cancellationError(
          "CANCELLATION_RESULT_UNCERTAIN",
          "Unable to confirm cancellation. Track the order before retrying."
        );
      }
    }
  );
}