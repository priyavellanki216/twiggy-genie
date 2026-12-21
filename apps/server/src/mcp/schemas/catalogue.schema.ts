import { z } from "zod";

// Shared, allowlisted dish representation for MCP tools.
export const mcpDishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),

  name: z.string().min(1),

  vegType: z.enum(["veg", "egg", "nonveg"]),

  jainFriendly: z.boolean(),

  spiceLevel: z.number().int().min(0).max(5),

  allergens: z.array(z.string()),

  price: z.number().int().nonnegative(),

  prepMinutes: z.number().int().nonnegative(),

  rating: z.number().min(0).max(5),

  etaMinutes: z.number().int().nonnegative(),

  distanceKm: z.number().nonnegative(),

  withinDefaultBudget: z.boolean(),
});

export const mcpLocationSourceSchema = z.enum([
  "DEFAULT_ADDRESS",
  "CITY_ESTIMATE",
]);

export type McpDish = z.infer<typeof mcpDishSchema>;