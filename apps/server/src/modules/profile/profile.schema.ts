import { z } from "zod";

import {
  dietSchema,
  allergenSchema,
  citySchema,
} from "../auth/auth.schema.js";

export const updateProfileSchema = z
  .object({
    diet: dietSchema.optional(),

    allergens: z
      .array(allergenSchema)
      .max(7)
      .transform((values) => [...new Set(values)])
      .optional(),

    city: citySchema.optional(),

    budget: z
      .number()
      .int()
      .min(0)
      .max(2147483647)
      .optional(),
  })
  .strict()
  .refine(
    (input) => Object.keys(input).length > 0,
    {
      message: "Provide at least one profile field.",
    }
  );

export const addressSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .default("Home"),

  addressLine: z
    .string()
    .trim()
    .min(5)
    .max(300),

  city: citySchema,

  latitude: z
    .number()
    .min(-90)
    .max(90),

  longitude: z
    .number()
    .min(-180)
    .max(180),
}).strict();

export type UpdateProfileInput = z.infer<
  typeof updateProfileSchema
>;

export type AddressInput = z.infer<
  typeof addressSchema
>;