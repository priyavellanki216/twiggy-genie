import { Router } from "express";

import type {
  ErrorRequestHandler,
} from "express";

import {
  requireWebAuth,
} from "../../middleware/auth.middleware.js";

import type {
  AuthSession,
} from "../../middleware/auth.middleware.js";

import {
  addCartItemSchema,
  updateCartItemSchema,
  replaceCartItemSchema,
  dishIdSchema,
} from "./cart.schema.js";

import {
  addToCart,
  viewCart,
  editCart,
  CartError,
} from "./cart.service.js";

export const cartRouter = Router();

cartRouter.use(requireWebAuth);

// GET /api/cart
cartRouter.get("/", async (_req, res) => {
  const auth = res.locals.auth as AuthSession;

  const cart = await viewCart(auth.userId);

  res.status(200).json({
    success: true,
    data: cart,
  });
});

// POST /api/cart/items
cartRouter.post("/items", async (req, res) => {
  const auth = res.locals.auth as AuthSession;

  const validation =
    addCartItemSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,

      error: {
        code: "INVALID_CART_INPUT",
        message: "Invalid cart input.",

        fields: validation.error.issues.map(
          (issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })
        ),
      },
    });

    return;
  }

  const cart = await addToCart(
    auth.userId,
    validation.data
  );

  res.status(200).json({
    success: true,
    data: cart,
  });
});

// Cart-specific error handling

// PATCH /api/cart/items/:dishId
cartRouter.patch("/items/:dishId", async (req, res) => {
  const auth = res.locals.auth as AuthSession;

  const dishId = dishIdSchema.safeParse(
    req.params.dishId
  );

  const validation = updateCartItemSchema.safeParse(
    req.body
  );

  if (!dishId.success || !validation.success) {
    res.status(400).json({
      success: false,

      error: {
        code: "INVALID_CART_UPDATE",
        message: "Invalid dish ID or quantity.",
      },
    });

    return;
  }

  const cart = await editCart(auth.userId, {
    action: "UPDATE",
    dishId: dishId.data,
    quantity: validation.data.quantity,
  });

  res.status(200).json({
    success: true,
    data: cart,
  });
});

// DELETE /api/cart/items/:dishId
cartRouter.delete("/items/:dishId", async (req, res) => {
  const auth = res.locals.auth as AuthSession;

  const dishId = dishIdSchema.safeParse(
    req.params.dishId
  );

  if (!dishId.success) {
    res.status(400).json({
      success: false,

      error: {
        code: "INVALID_DISH_ID",
        message: "Invalid dish ID.",
      },
    });

    return;
  }

  const cart = await editCart(auth.userId, {
    action: "REMOVE",
    dishId: dishId.data,
  });

  res.status(200).json({
    success: true,
    data: cart,
  });
});

// POST /api/cart/items/:dishId/replace
cartRouter.post(
  "/items/:dishId/replace",
  async (req, res) => {
    const auth = res.locals.auth as AuthSession;

    const dishId = dishIdSchema.safeParse(
      req.params.dishId
    );

    const validation =
      replaceCartItemSchema.safeParse(req.body);

    if (!dishId.success || !validation.success) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_REPLACEMENT",
          message: "Invalid replacement details.",
        },
      });

      return;
    }

    const cart = await editCart(auth.userId, {
      action: "REPLACE",
      dishId: dishId.data,
      newDishId: validation.data.newDishId,
      quantity: validation.data.quantity,
    });

    res.status(200).json({
      success: true,
      data: cart,
    });
  }
);

// DELETE /api/cart
cartRouter.delete("/", async (_req, res) => {
  const auth = res.locals.auth as AuthSession;

  const cart = await editCart(auth.userId, {
    action: "CLEAR",
  });

  res.status(200).json({
    success: true,
    data: cart,
  });
});

const cartErrorHandler: ErrorRequestHandler = (
  error,
  _req,
  res,
  next
) => {
  if (!(error instanceof CartError)) {
    next(error);
    return;
  }

  res.status(error.status).json({
    success: false,

    error: {
      code: error.code,
      message: error.message,
      details: error.details,
    },
  });
};

cartRouter.use(cartErrorHandler);