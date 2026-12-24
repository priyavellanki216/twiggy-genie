import {
  prisma,
} from "../../lib/prisma.js";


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
  trackOrder,
  getOrderHistory,
  cancelOrder,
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

// =====================================================
// G3 — AUTHENTICATED LIVE ORDER TRACKING
// =====================================================

orderRouter.get(
  "/:orderId/events",

  async (req, res) => {
    const auth =
      res.locals.auth as AuthSession;

    const orderId = z.uuid().safeParse(
      req.params.orderId
    );

    if (!orderId.success) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_ORDER_ID",

          message:
            "Invalid order identifier.",
        },
      });

      return;
    }

    let closed = false;

    let timer:
      | NodeJS.Timeout
      | undefined;

    let lastStatus = "";

    // Release resources when the customer disconnects.

    res.once("close", () => {
      closed = true;

      if (timer) {
        clearTimeout(timer);
      }
    });

    async function sendUpdate(): Promise<void> {
      if (closed) {
        return;
      }

      try {
        // Recheck customer ownership and session
        // validity throughout the stream.

        const order = await prisma.order.findFirst({
          where: {
            id: orderId.data,

            userId: auth.userId,

            user: {
              isActive: true,

              isEvalUser: false,

              accessTokens: {
                some: {
                  id: auth.tokenId,

                  type: "WEB",

                  revokedAt: null,

                  expiresAt: {
                    gt: new Date(),
                  },
                },
              },
            },
          },

          select: {
            id: true,

            status: true,
          },
        });

        if (closed) {
          return;
        }

        if (!order) {
          if (!res.headersSent) {
            res.status(404).json({
              success: false,

              error: {
                code: "ORDER_NOT_FOUND",

                message:
                  "The requested order is unavailable.",
              },
            });
          } else {
            res.end(
              "event: stop\ndata: {}\n\n"
            );
          }

          return;
        }

        if (!res.headersSent) {
          res.set({
            "Content-Type":
              "text/event-stream",

            "Cache-Control":
              "no-store, no-transform",

            "X-Accel-Buffering":
              "no",
          });

          res.flushHeaders();
        }

        // Send only changed order statuses.

        if (order.status !== lastStatus) {
          lastStatus = order.status;

          res.write(
            `data: ${JSON.stringify({
              id: order.id,

              status: order.status,

              timestamp:
                new Date().toISOString(),
            })}\n\n`
          );
        } else {
          // Keep the connection alive.
          res.write(": keepalive\n\n");
        }

        // Terminal orders need no additional updates.

        if (
          order.status === "DELIVERED" ||
          order.status === "CANCELLED"
        ) {
          res.end();

          return;
        }

        if (!closed) {
          timer = setTimeout(
            () => {
              void sendUpdate();
            },
            4000
          );
        }
      } catch {
        if (closed) {
          return;
        }

        if (!res.headersSent) {
          res.status(503).json({
            success: false,

            error: {
              code: "TRACKING_UNAVAILABLE",

              message:
                "Live tracking is temporarily unavailable.",
            },
          });
        } else {
          res.end();
        }
      }
    }

    await sendUpdate();
  }
);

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

// GET /api/orders
orderRouter.get("/", async (_req, res) => {
  const auth = res.locals.auth as AuthSession;

  const orders = await getOrderHistory(auth.userId);

  res.status(200).json({
    success: true,

    data: {
      count: orders.length,
      orders,
    },
  });
});

// GET /api/orders/:orderId
orderRouter.get("/:orderId", async (req, res) => {
  const auth = res.locals.auth as AuthSession;

  const orderId = z.uuid().safeParse(
    req.params.orderId
  );

  if (!orderId.success) {
    res.status(400).json({
      success: false,

      error: {
        code: "INVALID_ORDER_ID",
        message: "Invalid order identifier.",
      },
    });

    return;
  }

  const order = await trackOrder(
    auth.userId,
    orderId.data
  );

  res.status(200).json({
    success: true,
    data: order,
  });
});

// POST /api/orders/:orderId/cancel
orderRouter.post(
  "/:orderId/cancel",
  async (req, res) => {
    const auth = res.locals.auth as AuthSession;

    const orderId = z.uuid().safeParse(
      req.params.orderId
    );

    const validation = z.object({
      reason: z
        .string()
        .trim()
        .min(1)
        .max(300)
        .optional(),
    }).strict().safeParse(req.body ?? {});

    if (!orderId.success || !validation.success) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_CANCELLATION",
          message: "Invalid cancellation request.",
        },
      });

      return;
    }

    const result = await cancelOrder(
      auth.userId,
      orderId.data,
      validation.data.reason
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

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