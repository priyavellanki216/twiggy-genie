import { z } from "zod";

export const dietSchema = z.enum([
  "veg",
  "jain",
  "eggetarian",
  "nonveg",
]);

export const citySchema = z.enum([
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
]);

export const allergenSchema = z.enum([
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
]);

export const profileSchema = z.object({
  diet: dietSchema,

  allergens: z
    .array(allergenSchema)
    .max(7)
    .default([])
    .transform((values) => [...new Set(values)]),

  city: citySchema,

  budget: z
    .number()
    .int()
    .min(0)
    .max(2147483647)
    .default(500),
}).strict();

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(100),

  email: z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .max(254),

  password: z
    .string()
    .min(15, "Password must contain at least 15 characters.")
    .max(128),

  profile: profileSchema,
}).strict();

export type SignupInput = z.infer<typeof signupSchema>;

export type ProfileInput = z.infer<typeof profileSchema>;

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .max(254),

  password: z
    .string()
    .min(1)
    .max(128),
}).strict();

export type LoginInput = z.infer<typeof loginSchema>;