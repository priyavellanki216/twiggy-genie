import { z } from "zod";

export const dishIdSchema = z
  .string()
  .regex(/^D\d{4}$/, "Invalid dish ID.");

export const quantitySchema = z
  .number()
  .int()
  .min(1, "Quantity must be at least 1.")
  .max(100, "Quantity cannot exceed 100.");

export const addCartItemSchema = z.object({
  dishId: dishIdSchema,
  quantity: quantitySchema.default(1),
}).strict();

export const updateCartItemSchema = z.object({
  quantity: quantitySchema,
}).strict();

export const replaceCartItemSchema = z.object({
  newDishId: dishIdSchema,
  quantity: quantitySchema.optional(),
}).strict();

export type AddCartItemInput = z.infer<
  typeof addCartItemSchema
>;

export type UpdateCartItemInput = z.infer<
  typeof updateCartItemSchema
>;

export type ReplaceCartItemInput = z.infer<
  typeof replaceCartItemSchema
>;