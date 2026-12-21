import { z } from "zod";

const dishIdSchema = z.string().regex(/^D\d{4}$/);

const quantitySchema = z.number()
  .int()
  .min(1)
  .max(100);

const violationSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  allergens: z.array(z.string()).optional(),
});

// Individual cart item returned by the commerce service.
const cartItemSchema = z.object({
  dishId: dishIdSchema,

  name: z.string().min(1),

  restaurantId: z.string().regex(/^R\d{3}$/),

  restaurantName: z.string().min(1),

  quantity: quantitySchema,

  unitPrice: z.number().int().nonnegative(),

  subtotal: z.number().int().nonnegative(),

  vegType: z.enum(["veg", "egg", "nonveg"]),

  jainFriendly: z.boolean(),

  allergens: z.array(z.string()),

  spiceLevel: z.number().int().min(0).max(5),

  prepMinutes: z.number().int().nonnegative(),

  eligible: z.boolean(),

  violations: z.array(violationSchema),
});

// Shared output for view_cart and add_to_cart.
export const mcpCartOutputSchema = z.object({
  cartId: z.string().min(1),

  version: z.number().int().nonnegative(),

  restaurantId: z.string()
    .regex(/^R\d{3}$/)
    .nullable(),

  restaurantName: z.string().nullable(),

  items: z.array(cartItemSchema),

  distinctItems: z.number().int().nonnegative(),

  totalQuantity: z.number().int().nonnegative(),

  currency: z.literal("INR"),

  totalAmount: z.number().int().nonnegative(),

  defaultBudget: z.number().int().nonnegative(),

  overBudget: z.boolean(),

  budgetExcess: z.number().int().nonnegative(),

  requiresDoubleApproval: z.boolean(),

  allItemsEligible: z.boolean(),
});

// Discoverable MCP input schema.
export const mcpCartInputSchema = z.object({
  action: z.enum([
    "ADD",
    "UPDATE",
    "REMOVE",
    "REPLACE",
    "CLEAR",
  ])
    .default("ADD")
    .describe("Cart operation. Defaults to ADD."),

  dishId: dishIdSchema
    .optional()
    .describe("Existing or selected dish ID"),

  newDishId: dishIdSchema
    .optional()
    .describe("Replacement dish ID for REPLACE only"),

  quantity: quantitySchema
    .optional()
    .describe(
      "Quantity from 1 to 100. ADD increments quantity. UPDATE sets quantity."
    ),
}).strict();

// Enforce the exact arguments permitted for each operation.
export const cartOperationSchema = z.discriminatedUnion(
  "action",
  [
    z.object({
      action: z.literal("ADD"),
      dishId: dishIdSchema,
      quantity: quantitySchema.default(1),
    }).strict(),

    z.object({
      action: z.literal("UPDATE"),
      dishId: dishIdSchema,
      quantity: quantitySchema,
    }).strict(),

    z.object({
      action: z.literal("REMOVE"),
      dishId: dishIdSchema,
    }).strict(),

    z.object({
      action: z.literal("REPLACE"),
      dishId: dishIdSchema,
      newDishId: dishIdSchema,
      quantity: quantitySchema.optional(),
    }).strict(),

    z.object({
      action: z.literal("CLEAR"),
    }).strict(),
  ]
);

export const viewCartInputSchema = z.object({}).strict();

export type McpCartOutput = z.infer<
  typeof mcpCartOutputSchema
>;