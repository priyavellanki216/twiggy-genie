import { z } from "zod";

export const restaurantSearchSchema = z
  .object({
    query: z.string().trim().min(1).max(100).optional(),

    cuisine: z.string().trim().min(1).max(60).optional(),

    maxPrice: z.coerce
      .number()
      .int()
      .min(0)
      .max(100000)
      .optional(),

    minRating: z.coerce
      .number()
      .min(0)
      .max(5)
      .optional(),

    maxEta: z.coerce
      .number()
      .int()
      .min(1)
      .max(1440)
      .optional(),

    minSpice: z.coerce
      .number()
      .int()
      .min(0)
      .max(5)
      .optional(),

    maxSpice: z.coerce
      .number()
      .int()
      .min(0)
      .max(5)
      .optional(),

    vegOnly: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),

    jainOnly: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(30)
      .default(10),
  })
  .strict()
  .refine(
    (filters) =>
      filters.minSpice === undefined ||
      filters.maxSpice === undefined ||
      filters.minSpice <= filters.maxSpice,
    {
      message: "Minimum spice cannot exceed maximum spice.",
      path: ["minSpice"],
    }
  );

export const restaurantIdSchema = z
  .string()
  .regex(/^R\d{3}$/);

export type RestaurantSearchInput = z.infer<
  typeof restaurantSearchSchema
>;