import type {
  McpServer,
} from "@modelcontextprotocol/server";

import {
  trackOrder,
  OrderError,
} from "../../modules/orders/order.service.js";

import {
  mcpTrackOrderInputSchema,
  mcpTrackOrderOutputSchema,
} from "../schemas/order.schema.js";

function trackingError(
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

export function registerTrackOrderTool(
  server: McpServer,
  userId: string
): void {
  server.registerTool(
    "track_order",
    {
      title: "Track Twiggy order",

      description:
        "Retrieve the authenticated customer's order status, " +
        "restaurant details, purchased items, total amount, " +
        "original delivery ETA and lifecycle events. " +
        "Use the order ID returned by place_order. " +
        "Check canCancel before requesting cancellation. " +
        "Never invent order status or delivery progress. " +
        "The ETA is the original estimated delivery duration, " +
        "not the remaining delivery time. " +
        "This tool does not modify the order.",

      inputSchema: mcpTrackOrderInputSchema,

      outputSchema: mcpTrackOrderOutputSchema,

      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },

    async ({ orderId }) => {
      try {
        const order = await trackOrder(
          userId,
          orderId
        );

        const validated =
          mcpTrackOrderOutputSchema.safeParse({
            id: order.id,

            status: order.status,

            totalAmount: order.totalAmount,

            currency: order.currency,

            etaMinutes: order.etaMinutes,

            placedAt: order.placedAt.toISOString(),

            deliveredAt:
              order.deliveredAt?.toISOString() ?? null,

            cancelledAt:
              order.cancelledAt?.toISOString() ?? null,

            nextStatusAt:
              order.nextStatusAt?.toISOString() ?? null,

            restaurant: order.restaurant,

            items: order.items,

            events: order.events.map((event) => ({
              status: event.status,

              message: event.message,

              createdAt:
                event.createdAt.toISOString(),
            })),

            canCancel: order.canCancel,

            isCompleted: order.isCompleted,
          });

        if (!validated.success) {
          return trackingError(
            "INVALID_TRACKING_RESULT",
            "Order tracking data could not be validated."
          );
        }

        const data = validated.data;

        // Verify the returned order is the requested order.
        if (data.id !== orderId) {
          return trackingError(
            "TRACKING_MISMATCH",
            "The requested order could not be verified."
          );
        }

        // Verify historical order arithmetic.
        const calculatedTotal = data.items.reduce(
          (sum, item) => sum + item.subtotal,
          0
        );

        const invalidItem = data.items.some(
          (item) =>
            item.subtotal !==
            item.quantity * item.unitPrice
        );

        if (
          invalidItem ||
          calculatedTotal !== data.totalAmount
        ) {
          return trackingError(
            "TRACKING_INCONSISTENT",
            "The recorded order totals could not be verified."
          );
        }

        // Terminal orders must not allow cancellation.
        if (
          data.isCompleted &&
          data.canCancel
        ) {
          return trackingError(
            "INVALID_ORDER_STATE",
            "The current order state could not be verified."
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
          return trackingError(
            error.code,
            error.message
          );
        }

        return trackingError(
          "TRACKING_UNAVAILABLE",
          "Order tracking is temporarily unavailable."
        );
      }
    }
  );
}