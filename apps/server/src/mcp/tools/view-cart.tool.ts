import type {
  McpServer,
} from "@modelcontextprotocol/server";

import {
  viewCart,
  CartError,
} from "../../modules/cart/cart.service.js";

import {
  mcpCartOutputSchema,
  viewCartInputSchema,
} from "../schemas/cart.schema.js";

export function registerViewCartTool(
  server: McpServer,
  userId: string
): void {
  server.registerTool(
    "view_cart",
    {
      title: "View Twiggy cart",

      description:
        "Retrieve the authenticated customer's current cart. " +
        "Returns dishes, quantities, trusted prices, subtotals, " +
        "total amount in INR, eligibility, budget warnings, " +
        "cart version and high-value approval requirements. " +
        "Use this tool to inspect the cart before editing it " +
        "or when a previous cart mutation has an uncertain result. " +
        "This tool does not modify the cart or place an order.",

      inputSchema: viewCartInputSchema,

      outputSchema: mcpCartOutputSchema,

      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },

    async () => {
      try {
        const cart = await viewCart(userId);

        const validated = mcpCartOutputSchema.safeParse(
          cart
        );

        if (!validated.success) {
          return {
            isError: true as const,

            content: [
              {
                type: "text" as const,
                text:
                  "INVALID_CART_RESULT: Cart data could not be validated.",
              },
            ],
          };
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
          return {
            isError: true as const,

            content: [
              {
                type: "text" as const,
                text: JSON.stringify({
                  code: error.code,
                  message: error.message,
                }),
              },
            ],
          };
        }

        return {
          isError: true as const,

          content: [
            {
              type: "text" as const,
              text:
                "CART_UNAVAILABLE: Cart retrieval is temporarily unavailable.",
            },
          ],
        };
      }
    }
  );
}