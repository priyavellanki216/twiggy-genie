import { Router } from "express";

import {
  requireWebAuth,
} from "../../middleware/auth.middleware.js";

import type {
  AuthSession,
} from "../../middleware/auth.middleware.js";

import {
  restaurantSearchSchema,
  restaurantIdSchema,
} from "./restaurant.schema.js";

import {
  searchRestaurants,
  getRestaurantMenu,
} from "./restaurant.service.js";

export const restaurantRouter = Router();

restaurantRouter.use(requireWebAuth);

// GET /api/restaurants
restaurantRouter.get("/", async (req, res) => {
  const auth = res.locals.auth as AuthSession;

  const validation = restaurantSearchSchema.safeParse(
    req.query
  );

  if (!validation.success) {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_FILTERS",
        message: "Invalid restaurant search filters.",
        fields: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      },
    });

    return;
  }

  const result = await searchRestaurants(
    auth.userId,
    validation.data
  );

  if (!result) {
    res.status(400).json({
      success: false,
      error: {
        code: "PROFILE_REQUIRED",
        message: "A valid customer profile is required.",
      },
    });

    return;
  }

  res.status(200).json({
    success: true,
    data: result,
  });
});

// GET /api/restaurants/:id/menu
restaurantRouter.get("/:id/menu", async (req, res) => {
  const auth = res.locals.auth as AuthSession;

  const validation = restaurantIdSchema.safeParse(
    req.params.id
  );

  if (!validation.success) {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_RESTAURANT_ID",
        message: "Invalid restaurant ID.",
      },
    });

    return;
  }

  const result = await getRestaurantMenu(
    auth.userId,
    validation.data
  );

  if (!result) {
    res.status(404).json({
      success: false,
      error: {
        code: "RESTAURANT_NOT_FOUND",
        message: "Restaurant unavailable in your city.",
      },
    });

    return;
  }

  res.status(200).json({
    success: true,
    data: result,
  });
});