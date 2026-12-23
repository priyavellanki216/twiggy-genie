import type {
  McpServer,
} from "@modelcontextprotocol/server";

import {
  previewOrder,
  OrderError,
} from "../../modules/orders/order.service.js";

import {
  CartError,
} from "../../modules/cart/cart.service.js";

import {
  mcpPreviewOrderInputSchema,
  mcpPreviewOrderOutputSchema,
} from "../schemas/order.schema.js";

function previewError(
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

export function registerPreviewOrderTool(
  server: McpServer,
  userId: string
): void {
  server.registerTool(
    "preview_order",
    {
      title: "Preview Twiggy order",

      description:
        "Create a checkout preview for the authenticated " +
        "customer's current cart. Revalidates availability, " +
        "diet, allergens, prices, delivery address and ETA. " +
        "Returns an expiring confirmation ID. " +
        "Creating a new preview invalidates older previews. " +
        "Show the customer the restaurant, items, quantities, " +
        "total amount, delivery summary, ETA and budget warnings. " +
        "Wait for explicit customer approval before calling " +
        "place_order. Never display internal confirmation IDs " +
        "in the customer-facing message. " +
        "This tool does not place an order.",

      inputSchema: mcpPreviewOrderInputSchema,

      outputSchema: mcpPreviewOrderOutputSchema,

      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },

    async () => {
      try {
        const preview = await previewOrder(userId);

        const validated =
          mcpPreviewOrderOutputSchema.safeParse({
            ...preview,

            expiresAt: preview.expiresAt.toISOString(),

            deliveryAddress: {
              label: preview.deliveryAddress.label,
              city: preview.deliveryAddress.city,
            },
          });

        if (!validated.success) {
          return previewError(
            "INVALID_PREVIEW_RESULT",
            "The order preview could not be validated. Request a new preview."
          );
        }

        const data = validated.data;

        // Verify the returned order arithmetic.
        const calculatedTotal = data.items.reduce(
          (sum, item) => sum + item.subtotal,
          0
        );

        const calculatedQuantity = data.items.reduce(
          (sum, item) => sum + item.quantity,
          0
        );

        const invalidItem = data.items.some(
          (item) =>
            item.subtotal !==
            item.unitPrice * item.quantity
        );

        if (
          invalidItem ||
          data.totalAmount !== calculatedTotal ||
          data.totalQuantity !== calculatedQuantity ||
          data.requiresDoubleApproval !==
            (data.totalAmount > 2000) ||
          data.overBudget !==
            (data.totalAmount > data.defaultBudget) ||
          data.budgetExcess !==
            Math.max(0, data.totalAmount - data.defaultBudget)
        ) {
          return previewError(
            "PREVIEW_INCONSISTENT",
            "Order totals could not be verified. Request a new preview."
          );
        }

        if (
          Date.parse(data.expiresAt) <= Date.now()
        ) {
          return previewError(
            "CONFIRMATION_EXPIRED",
            "The confirmation expired. Request a new preview."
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
        if (
          error instanceof OrderError ||
          error instanceof CartError
        ) {
          return previewError(
            error.code,
            error.message
          );
        }

        return previewError(
          "PREVIEW_UNAVAILABLE",
          "Unable to generate an order preview. Please try again."
        );
      }
    }
  );
}