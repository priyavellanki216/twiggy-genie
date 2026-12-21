import { z } from "zod";

import {
  dietSchema,
  allergenSchema,
} from "../auth/auth.schema.js";

const policyProfileSchema = z.object({
  diet: dietSchema,
  allergens: z.array(allergenSchema),
});

const policyDishSchema = z.object({
  vegType: z.enum(["veg", "egg", "nonveg"]),
  jainFriendly: z.boolean(),
  allergens: z.array(allergenSchema),
});

type Diet = z.infer<typeof dietSchema>;

type DishType = "veg" | "egg" | "nonveg";

export type FoodViolationCode =
  | "INVALID_PROFILE"
  | "INVALID_DISH"
  | "DIET_VIOLATION"
  | "JAIN_VIOLATION"
  | "ALLERGEN_CONFLICT"
  | "RESTAURANT_CLOSED"
  | "INVALID_AVAILABILITY";

export interface FoodViolation {
  code: FoodViolationCode;
  message: string;
  allergens?: string[];
}

export interface FoodPolicyResult {
  allowed: boolean;
  violations: FoodViolation[];
}

const allowedDishTypes: Record<Diet, readonly DishType[]> = {
  veg: ["veg"],
  jain: ["veg"],
  eggetarian: ["veg", "egg"],
  nonveg: ["veg", "egg", "nonveg"],
};

export function evaluateFoodPolicy(
  profileInput: unknown,
  dishInput: unknown,
  restaurantOpen: unknown
): FoodPolicyResult {
  const violations: FoodViolation[] = [];

  const profileResult =
    policyProfileSchema.safeParse(profileInput);

  const dishResult =
    policyDishSchema.safeParse(dishInput);

  if (!profileResult.success) {
    violations.push({
      code: "INVALID_PROFILE",
      message: "Dietary profile is missing or invalid.",
    });
  }

  if (!dishResult.success) {
    violations.push({
      code: "INVALID_DISH",
      message: "Dish safety information is missing or invalid.",
    });
  }

  if (typeof restaurantOpen !== "boolean") {
    violations.push({
      code: "INVALID_AVAILABILITY",
      message: "Restaurant availability could not be verified.",
    });
  } else if (!restaurantOpen) {
    violations.push({
      code: "RESTAURANT_CLOSED",
      message: "This restaurant is currently closed.",
    });
  }

  if (!profileResult.success || !dishResult.success) {
    return {
      allowed: false,
      violations,
    };
  }

  const profile = profileResult.data;
  const dish = dishResult.data;

  // Enforce dietary restrictions.
  const permittedTypes = allowedDishTypes[profile.diet];

  if (!permittedTypes.includes(dish.vegType)) {
    violations.push({
      code: "DIET_VIOLATION",
      message: "This dish conflicts with your dietary preferences.",
    });
  }

  // Enforce Jain requirements independently.
  if (
    profile.diet === "jain" &&
    !dish.jainFriendly
  ) {
    violations.push({
      code: "JAIN_VIOLATION",
      message: "This dish is not marked as Jain-friendly.",
    });
  }

  // Check every recorded allergen.
  const conflictingAllergens = [
    ...new Set(
      profile.allergens.filter((allergen) =>
        dish.allergens.includes(allergen)
      )
    ),
  ];

  if (conflictingAllergens.length > 0) {
    violations.push({
      code: "ALLERGEN_CONFLICT",
      message: "This dish contains a listed allergen.",
      allergens: conflictingAllergens,
    });
  }

  return {
    allowed: violations.length === 0,
    violations,
  };
}