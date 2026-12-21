import { Router } from "express";

import type {
  ErrorRequestHandler,
} from "express";

import { z } from "zod";

import {
  requireWebAuth,
} from "../../middleware/auth.middleware.js";

import type {
  AuthSession,
} from "../../middleware/auth.middleware.js";

import {
  previewOrder,
  placeOrder,
  OrderError,
} from "./order.service.js";

import {
  placeOrderSchema,
} from "./order.schema.js";

import {
  CartError,
} from "../cart/cart.service.js";

export const orderRouter = Router();

orderRouter.use(requireWebAuth);

// POST /api/orders/preview
orderRouter.post("/preview", async (req, res) => {
  const auth = res.locals.auth as AuthSession;

  const validation = z
    .object({})
    .strict()
    .safeParse(req.body ?? {});

  if (!validation.success) {
    res.status(400).json({
      success: false,

      error: {
        code: "INVALID_PREVIEW_INPUT",
        message: "Order preview does not accept custom order data.",
      },
    });

    return;
  }

  const preview = await previewOrder(auth.userId);

  res.setHeader("Cache-Control", "no-store");

  res.status(200).json({
    success: true,
    data: preview,
  });
});

// POST /api/orders/place
orderRouter.post("/place", async (req, res) => {
  const auth = res.locals.auth as AuthSession;

  res.setHeader("Cache-Control", "no-store");

  const validation =
    placeOrderSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,

      error: {
        code: "INVALID_CONFIRMATION_INPUT",
        message: "A valid confirmation ID is required.",
      },
    });

    return;
  }

  const result = await placeOrder(
    auth.userId,
    validation.data
  );

  if (result.status === "SECOND_CONFIRMATION_REQUIRED") {
    res.status(200).json({
      success: true,
      data: result,
    });

    return;
  }

  res.status(201).json({
    success: true,
    data: result,
  });
});

// Order-specific errors
const orderErrorHandler: ErrorRequestHandler = (
  error,
  _req,
  res,
  next
) => {
  if (
    !(error instanceof OrderError) &&
    !(error instanceof CartError)
  ) {
    next(error);
    return;
  }

  res.status(error.status).json({
    success: false,

    error: {
      code: error.code,
      message: error.message,
    },
  });
};

orderRouter.use(orderErrorHandler);