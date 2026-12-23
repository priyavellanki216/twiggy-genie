import { z } from "zod";

import {
  placeOrderSchema,
} from "../../modules/orders/order.schema.js";

// Reuse the commerce confirmation token validation.
const confirmationIdSchema =
  placeOrderSchema.shape.confirmationId;

// Preview exclusively uses trusted cart data.
export const mcpPreviewOrderInputSchema = z
  .object({})
  .strict();

// Reuse the existing commerce validation rules.
export const mcpPlaceOrderInputSchema = placeOrderSchema;

// Shared order identifier.
export const mcpOrderIdSchema = z.string().uuid();

// Shared purchased item structure.
export const mcpOrderItemSchema = z.object({
  dishId: z.string().regex(/^D\d{4}$/),

  name: z.string().min(1),

  quantity: z.number().int().min(1).max(100),

  unitPrice: z.number().int().nonnegative(),

  subtotal: z.number().int().nonnegative(),
});

// Limit address exposure to the delivery label and city.
const deliverySummarySchema = z.object({
  label: z.string().min(1),
  city: z.string().min(1),
});

// Validated preview output.
export const mcpPreviewOrderOutputSchema = z.object({
  cartId: z.string().min(1),

  cartVersion: z.number().int().nonnegative(),

  restaurantId: z.string().regex(/^R\d{3}$/),

  restaurantName: z.string().min(1),

  items: z.array(mcpOrderItemSchema).min(1),

  totalQuantity: z.number().int().positive(),

  currency: z.literal("INR"),

  totalAmount: z.number().int().nonnegative(),

  defaultBudget: z.number().int().nonnegative(),

  overBudget: z.boolean(),

  budgetExcess: z.number().int().nonnegative(),

  requiresDoubleApproval: z.boolean(),

  etaMinutes: z.number().int().nonnegative(),

  deliveryAddress: deliverySummarySchema,

  confirmationId: confirmationIdSchema,

  expiresAt: z.iso.datetime(),

  confirmationRequired: z.literal(true),

  approvalMessage: z.string().min(1),
});

// Successfully placed order.
const placedOrderSchema = z.object({
  id: mcpOrderIdSchema,

  status: z.literal("PLACED"),

  totalAmount: z.number().int().nonnegative(),

  etaMinutes: z.number().int().nonnegative(),

  placedAt: z.iso.datetime(),

  restaurantName: z.string().min(1),

  items: z.array(mcpOrderItemSchema).min(1),

  currency: z.literal("INR"),
});

// MCP requires an object-shaped output schema.
// The refinement enforces valid combinations of response fields.
export const mcpPlaceOrderOutputSchema = z
  .object({
    status: z.enum([
      "PLACED",
      "SECOND_CONFIRMATION_REQUIRED",
    ]),

    orderPlaced: z.boolean(),

    order: placedOrderSchema.optional(),

    secondApprovalId: confirmationIdSchema.optional(),

    totalAmount: z.number()
      .int()
      .nonnegative()
      .optional(),

    expiresAt: z.iso.datetime().optional(),

    message: z.string().min(1),
  })
  .refine(
    (result) => {
      if (result.status === "PLACED") {
        return (
          result.orderPlaced === true &&
          result.order !== undefined &&
          result.secondApprovalId === undefined &&
          result.expiresAt === undefined &&
          result.totalAmount === undefined
        );
      }

      return (
        result.orderPlaced === false &&
        result.order === undefined &&
        result.secondApprovalId !== undefined &&
        result.expiresAt !== undefined &&
        result.totalAmount !== undefined &&
        result.totalAmount > 2000
      );
    },
    {
      message: "Inconsistent order placement response.",
    }
  );

// Used later by track_order.
export const mcpTrackOrderInputSchema = z
  .object({
    orderId: mcpOrderIdSchema,
  })
  .strict();

// Supported order lifecycle states.
export const mcpOrderStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);

// Restaurant information exposed during tracking.
const trackingRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),

  name: z.string().min(1),

  cuisine: z.string().min(1),
});

// Historical purchased items.
const trackingItemSchema = z.object({
  dishId: z.string().regex(/^D\d{4}$/),

  dishName: z.string().min(1),

  quantity: z.number().int().positive(),

  unitPrice: z.number().int().nonnegative(),

  subtotal: z.number().int().nonnegative(),
});

// Order lifecycle events.
const trackingEventSchema = z.object({
  status: mcpOrderStatusSchema,

  message: z.string().min(1),

  createdAt: z.iso.datetime(),
});

// Structured output for track_order.
export const mcpTrackOrderOutputSchema = z.object({
  id: mcpOrderIdSchema,

  status: mcpOrderStatusSchema,

  totalAmount: z.number().int().nonnegative(),

  currency: z.literal("INR"),

  etaMinutes: z.number().int().nonnegative(),

  placedAt: z.iso.datetime(),

  deliveredAt: z.iso.datetime().nullable(),

  cancelledAt: z.iso.datetime().nullable(),

  nextStatusAt: z.iso.datetime().nullable(),

  restaurant: trackingRestaurantSchema,

  items: z.array(trackingItemSchema).min(1),

  events: z.array(trackingEventSchema).min(1),

  canCancel: z.boolean(),

  isCompleted: z.boolean(),
});

// Structured input for cancel_order.
export const mcpCancelOrderInputSchema = z
  .object({
    orderId: mcpOrderIdSchema.describe(
      "Order ID belonging to the authenticated customer."
    ),

    reason: z.string()
      .trim()
      .min(1)
      .max(300)
      .optional()
      .describe(
        "Optional cancellation reason supplied by the customer."
      ),
  })
  .strict();

// Structured output for successful cancellation.
export const mcpCancelOrderOutputSchema = z.object({
  orderId: mcpOrderIdSchema,

  status: z.literal("CANCELLED"),

  cancelledAt: z.iso.datetime(),

  message: z.string().min(1),
});
