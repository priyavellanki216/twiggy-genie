import type {
  McpServer,
} from "@modelcontextprotocol/server";

import {
  addToCart,
  editCart,
  CartError,
} from "../../modules/cart/cart.service.js";

import {
  mcpCartInputSchema,
  mcpCartOutputSchema,
  cartOperationSchema,
} from "../schemas/cart.schema.js";

function cartToolError(
  code: string,
  message: string,
  details?: unknown
) {
  return {
    isError: true as const,

    content: [
      {
        type: "text" as const,

        text: JSON.stringify({
          code,
          message,
          ...(details !== undefined
            ? { details }
            : {}),
        }),
      },
    ],
  };
}

export function registerAddToCartTool(
  server: McpServer,
  userId: string
): void {
  server.registerTool(
    "add_to_cart",
    {
      title: "Manage Twiggy cart",

      description:
        "Modify the authenticated customer's cart. " +
        "ADD is the default action and increments an existing " +
        "dish quantity. UPDATE sets an exact quantity. " +
        "REMOVE deletes one dish. REPLACE swaps a dish " +
        "atomically and preserves its quantity unless specified. " +
        "CLEAR removes all items and requires an explicit customer request. " +
        "Use dish IDs returned by search_restaurants or get_menu. " +
        "Diet, allergens, availability and restaurant restrictions " +
        "are enforced by the commerce service. " +
        "Never supply prices or customer IDs. " +
        "Review budget warnings before checkout. " +
        "If a mutation result is uncertain, call view_cart " +
        "before attempting another mutation. " +
        "This tool never places an order.",

      inputSchema: mcpCartInputSchema,

      outputSchema: mcpCartOutputSchema,

      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },

    async (input) => {
      const validation = cartOperationSchema.safeParse(
        input
      );

      if (!validation.success) {
        return cartToolError(
          "INVALID_CART_OPERATION",
          "Invalid arguments for the selected cart operation.",
          validation.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          }))
        );
      }

      const operation = validation.data;

      try {
        const cart =
          operation.action === "ADD"
            ? await addToCart(userId, {
                dishId: operation.dishId,
                quantity: operation.quantity,
              })
            : await editCart(userId, operation);

        const validated = mcpCartOutputSchema.safeParse(
          cart
        );

        if (!validated.success) {
          return cartToolError(
            "CART_RESULT_UNCERTAIN",
            "The cart may have changed. Call view_cart before retrying."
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
        if (error instanceof CartError) {
          return cartToolError(
            error.code,
            error.message,
            error.details
          );
        }

        return cartToolError(
          "CART_RESULT_UNCERTAIN",
          "Unable to confirm the cart operation. Call view_cart before retrying."
        );
      }
    }
  );
}