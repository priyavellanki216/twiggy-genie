import { isDeepStrictEqual } from "node:util";

import type {
  PlaceOrderInput,
} from "./order.schema.js";

import { prisma } from "../../lib/prisma.js";

import type {
  Prisma,
} from "../../generated/prisma/client.js";

import {
  generateToken,
  hashToken,
} from "../../lib/security.js";

import {
  calculateDeliveryETA,
} from "../../lib/delivery.js";

import {
  readCart,
  invalidateConfirmations,
} from "../cart/cart.service.js";

const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

export class OrderError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 400
  ) {
    super(message);
    this.name = "OrderError";
  }
}

// Lock the authenticated customer's cart.
// Cart edits also update this same database row.
async function lockCart(
  tx: Prisma.TransactionClient,
  userId: string
) {
  const rows = await tx.$queryRaw<
    Array<{ id: string }>
  >`
    SELECT id
    FROM carts
    WHERE user_id = ${userId}
    FOR UPDATE
  `;

  if (rows.length !== 1) {
    throw new OrderError(
      "CART_NOT_FOUND",
      "Customer cart was not found.",
      404
    );
  }
}

// Build the order from trusted database records.
async function buildOrderSnapshot(
  tx: Prisma.TransactionClient,
  userId: string
) {
  const cart = await readCart(tx, userId);

  if (
    cart.items.length === 0 ||
    !cart.restaurantId
  ) {
    throw new OrderError(
      "EMPTY_CART",
      "Add at least one dish before checkout.",
      400
    );
  }

  if (!cart.allItemsEligible) {
    throw new OrderError(
      "UNSAFE_CART",
      "One or more items are no longer eligible.",
      422
    );
  }

  const restaurantId = cart.restaurantId;

  const mixedRestaurants = cart.items.some(
    (item) => item.restaurantId !== restaurantId
  );

  if (mixedRestaurants) {
    throw new OrderError(
      "RESTAURANT_CONFLICT",
      "All items must belong to one restaurant.",
      409
    );
  }

  const customer = await tx.user.findUnique({
    where: {
      id: userId,
    },

    select: {
      isActive: true,

      profile: {
        select: {
          city: true,
          budget: true,
          diet: true,
          allergens: true,
        },
      },

      addresses: {
        where: {
          isDefault: true,
        },

        take: 1,

        select: {
          id: true,
          label: true,
          addressLine: true,
          city: true,
          latitude: true,
          longitude: true,
        },
      },
    },
  });

  if (!customer?.isActive || !customer.profile) {
    throw new OrderError(
      "INVALID_PROFILE",
      "An active customer profile is required.",
      403
    );
  }

  const address = customer.addresses[0];

  if (!address) {
    throw new OrderError(
      "ADDRESS_REQUIRED",
      "Please save a delivery address before checkout.",
      400
    );
  }

  const restaurant = await tx.restaurant.findUnique({
    where: {
      id: restaurantId,
    },

    select: {
      id: true,
      name: true,
      city: true,
      isOpen: true,
      lat: true,
      lng: true,
    },
  });

  if (!restaurant || !restaurant.isOpen) {
    throw new OrderError(
      "RESTAURANT_CLOSED",
      "The restaurant is unavailable.",
      409
    );
  }

  if (
    restaurant.city !== customer.profile.city ||
    address.city !== customer.profile.city
  ) {
    throw new OrderError(
      "CITY_MISMATCH",
      "The delivery address and restaurant must be in the same city.",
      400
    );
  }

  // Assume dishes are prepared in parallel.
  const prepMinutes = Math.max(
    ...cart.items.map((item) => item.prepMinutes)
  );

  const delivery = calculateDeliveryETA(
    {
      latitude: restaurant.lat,
      longitude: restaurant.lng,
    },
    {
      latitude: address.latitude,
      longitude: address.longitude,
    },
    prepMinutes
  );

  const items = cart.items
    .map((item) => ({
      dishId: item.dishId,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      subtotal: item.subtotal,
    }))
    .sort((a, b) => a.dishId.localeCompare(b.dishId));

  return {
    cartId: cart.cartId,
    cartVersion: cart.version,

    restaurantId: restaurant.id,
    restaurantName: restaurant.name,

    items,
    totalQuantity: cart.totalQuantity,

    currency: "INR",
    totalAmount: cart.totalAmount,

    defaultBudget: customer.profile.budget,
    overBudget: cart.overBudget,
    budgetExcess: cart.budgetExcess,

    requiresDoubleApproval:
      cart.totalAmount > 2000,

    etaMinutes: delivery.totalMinutes,

    deliveryAddress: address,

    dietaryProfile: {
      diet: customer.profile.diet,
      allergens: [...customer.profile.allergens].sort(),
    },
  };
}

// Issue a fresh confirmation for the current cart.
export async function previewOrder(userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockCart(tx, userId);

    const snapshot = await buildOrderSnapshot(
      tx,
      userId
    );

    // Only the newest preview remains valid.
    await invalidateConfirmations(
      tx,
      snapshot.cartId,
      userId
    );

    const confirmationId = generateToken();

    const expiresAt = new Date(
      Date.now() + CONFIRMATION_TTL_MS
    );

    await tx.orderConfirmation.create({
      data: {
        userId,
        cartId: snapshot.cartId,
        cartVersion: snapshot.cartVersion,

        tokenHash: hashToken(confirmationId),

        totalAmount: snapshot.totalAmount,

        snapshot,

        requiresDoubleApproval:
          snapshot.requiresDoubleApproval,

        status: "PENDING",

        expiresAt,
      },
    });

    return {
      ...snapshot,

      confirmationId,
      expiresAt,

      confirmationRequired: true,

      approvalMessage: snapshot.requiresDoubleApproval
        ? "This order exceeds ₹2,000 and requires two explicit approvals."
        : snapshot.overBudget
          ? "This order exceeds your default budget. Please confirm the amount."
          : "Please confirm your order before placement.",
    };
  });
}

// =====================================================
// SECURE ORDER PLACEMENT
// =====================================================

export async function placeOrder(
  userId: string,
  input: PlaceOrderInput
) {
  return prisma.$transaction(async (tx) => {
    // Serialize placement with cart modifications.
    await lockCart(tx, userId);

    const isSecondApproval =
      input.secondApprovalId !== undefined;

    // The second approval requires both credentials.
    const lookupHash = isSecondApproval
      ? hashToken(
          `${input.confirmationId}.${input.secondApprovalId}`
        )
      : hashToken(input.confirmationId);

    const confirmation =
      await tx.orderConfirmation.findUnique({
        where: {
          tokenHash: lookupHash,
        },

        select: {
          id: true,
          userId: true,
          cartId: true,
          cartVersion: true,
          totalAmount: true,
          snapshot: true,
          status: true,
          requiresDoubleApproval: true,
          firstApprovedAt: true,
          expiresAt: true,
          consumedAt: true,
        },
      });

    // Confirmation must belong to this customer.
    if (
      !confirmation ||
      confirmation.userId !== userId
    ) {
      throw new OrderError(
        "INVALID_CONFIRMATION",
        "Order confirmation is invalid.",
        409
      );
    }

    if (
      confirmation.status === "CONSUMED" ||
      confirmation.consumedAt !== null
    ) {
      throw new OrderError(
        "CONFIRMATION_ALREADY_USED",
        "This confirmation has already been used.",
        409
      );
    }

    if (confirmation.status === "INVALIDATED") {
      throw new OrderError(
        "CONFIRMATION_INVALIDATED",
        "Your cart or preferences changed. Preview again.",
        409
      );
    }

    if (
      confirmation.status === "EXPIRED" ||
      confirmation.expiresAt.getTime() <= Date.now()
    ) {
      throw new OrderError(
        "CONFIRMATION_EXPIRED",
        "Your confirmation expired. Preview again.",
        410
      );
    }

    // Enforce the expected approval stage.
    if (
      (!isSecondApproval &&
        confirmation.status !== "PENDING") ||
      (isSecondApproval &&
        (
          confirmation.status !==
            "AWAITING_SECOND_APPROVAL" ||
          !confirmation.requiresDoubleApproval ||
          !confirmation.firstApprovedAt
        ))
    ) {
      throw new OrderError(
        "INVALID_APPROVAL_STAGE",
        "The approval sequence is invalid.",
        409
      );
    }

    // Rebuild all trusted order details.
    const currentSnapshot = await buildOrderSnapshot(
      tx,
      userId
    );

    if (
      confirmation.cartId !== currentSnapshot.cartId ||
      confirmation.cartVersion !==
        currentSnapshot.cartVersion ||
      confirmation.totalAmount !==
        currentSnapshot.totalAmount ||
      confirmation.requiresDoubleApproval !==
        currentSnapshot.requiresDoubleApproval ||
      !isDeepStrictEqual(
        confirmation.snapshot,
        currentSnapshot
      )
    ) {
      throw new OrderError(
        "ORDER_CHANGED",
        "Order details changed. A fresh preview is required.",
        409
      );
    }

    // High-value orders require a separate approval.
    if (
      currentSnapshot.requiresDoubleApproval &&
      !isSecondApproval
    ) {
      const secondApprovalId = generateToken();

      const combinedHash = hashToken(
        `${input.confirmationId}.${secondApprovalId}`
      );

      const approvedAt = new Date();

      const updated =
        await tx.orderConfirmation.updateMany({
          where: {
            id: confirmation.id,
            userId,
            status: "PENDING",
            consumedAt: null,
            expiresAt: {
              gt: approvedAt,
            },
          },

          data: {
            status: "AWAITING_SECOND_APPROVAL",
            firstApprovedAt: approvedAt,
            tokenHash: combinedHash,
          },
        });

      if (updated.count !== 1) {
        throw new OrderError(
          "CONFIRMATION_UNAVAILABLE",
          "Confirmation is no longer available.",
          409
        );
      }

      return {
        status: "SECOND_CONFIRMATION_REQUIRED" as const,

        orderPlaced: false,

        secondApprovalId,

        totalAmount: currentSnapshot.totalAmount,

        expiresAt: confirmation.expiresAt,

        message:
          `Your order is ₹${currentSnapshot.totalAmount}. ` +
          "Please confirm again to place this high-value order.",
      };
    }

    // Atomically consume the valid confirmation.
    const now = new Date();

    const consumed =
      await tx.orderConfirmation.updateMany({
        where: {
          id: confirmation.id,
          userId,
          tokenHash: lookupHash,

          status: isSecondApproval
            ? "AWAITING_SECOND_APPROVAL"
            : "PENDING",

          consumedAt: null,

          expiresAt: {
            gt: now,
          },
        },

        data: {
          status: "CONSUMED",
          consumedAt: now,
        },
      });

    if (consumed.count !== 1) {
      throw new OrderError(
        "CONFIRMATION_UNAVAILABLE",
        "Confirmation was used, changed or expired.",
        409
      );
    }

    // Create the authoritative order.
    const order = await tx.order.create({
      data: {
        userId,

        restaurantId:
          currentSnapshot.restaurantId,

        confirmationId: confirmation.id,

        status: "PLACED",

        totalAmount:
          currentSnapshot.totalAmount,

        etaMinutes:
          currentSnapshot.etaMinutes,

        deliveryAddress:
          currentSnapshot.deliveryAddress,

        // Initial simulator transition.
        nextStatusAt: new Date(
          now.getTime() + 60_000
        ),
      },

      select: {
        id: true,
        status: true,
        totalAmount: true,
        etaMinutes: true,
        placedAt: true,
      },
    });

    // Preserve the purchased items and prices.
    await tx.orderItem.createMany({
      data: currentSnapshot.items.map((item) => ({
        orderId: order.id,
        dishId: item.dishId,
        dishName: item.name,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        subtotal: item.subtotal,
      })),
    });

    // Record the first lifecycle event.
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        status: "PLACED",
        message: "Order placed successfully.",
      },
    });

    // Clear only the authenticated customer's cart.
    await tx.cartItem.deleteMany({
      where: {
        cartId: currentSnapshot.cartId,
      },
    });

    await tx.cart.update({
      where: {
        id: currentSnapshot.cartId,
      },

      data: {
        version: {
          increment: 1,
        },
      },
    });

    // Invalidate any other pending confirmations.
    await invalidateConfirmations(
      tx,
      currentSnapshot.cartId,
      userId
    );

    return {
      status: "PLACED" as const,

      orderPlaced: true,

      order: {
        ...order,
        restaurantName:
          currentSnapshot.restaurantName,

        items: currentSnapshot.items,

        currency: "INR",
      },

      message: "Your order has been placed successfully.",
    };
  });
}
// =====================================================
// ORDER TRACKING AND HISTORY
// =====================================================

export async function trackOrder(
  userId: string,
  orderId: string
) {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      userId,
    },

    select: {
      id: true,
      status: true,
      totalAmount: true,
      etaMinutes: true,
      placedAt: true,
      deliveredAt: true,
      cancelledAt: true,
      cancelReason: true,
      nextStatusAt: true,

      restaurant: {
        select: {
          id: true,
          name: true,
          cuisine: true,
        },
      },

      items: {
        select: {
          dishId: true,
          dishName: true,
          quantity: true,
          unitPrice: true,
          subtotal: true,
        },
      },

      events: {
        select: {
          status: true,
          message: true,
          createdAt: true,
        },

        orderBy: {
          createdAt: "asc",
        },
      },
    },
  });

  if (!order) {
    throw new OrderError(
      "ORDER_NOT_FOUND",
      "Order was not found.",
      404
    );
  }

  return {
    ...order,
    currency: "INR",

    canCancel:
      order.status === "PLACED" ||
      order.status === "ACCEPTED",

    isCompleted:
      order.status === "DELIVERED" ||
      order.status === "CANCELLED",
  };
}

export async function getOrderHistory(
  userId: string
) {
  return prisma.order.findMany({
    where: {
      userId,
    },

    select: {
      id: true,
      status: true,
      totalAmount: true,
      etaMinutes: true,
      placedAt: true,
      deliveredAt: true,
      cancelledAt: true,

      restaurant: {
        select: {
          id: true,
          name: true,
        },
      },

      items: {
        select: {
          dishId: true,
          dishName: true,
          quantity: true,
          unitPrice: true,
        },
      },
    },

    orderBy: {
      placedAt: "desc",
    },

    take: 50,
  });
}

// =====================================================
// ORDER CANCELLATION
// =====================================================

export async function cancelOrder(
  userId: string,
  orderId: string,
  reason?: string
) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: {
        id: orderId,
        userId,
      },

      select: {
        id: true,
        status: true,
      },
    });

    if (!order) {
      throw new OrderError(
        "ORDER_NOT_FOUND",
        "Order was not found.",
        404
      );
    }

    if (order.status === "CANCELLED") {
      throw new OrderError(
        "ORDER_ALREADY_CANCELLED",
        "This order has already been cancelled.",
        409
      );
    }

    if (
      order.status !== "PLACED" &&
      order.status !== "ACCEPTED"
    ) {
      throw new OrderError(
        "CANCELLATION_NOT_ALLOWED",
        "This order can no longer be cancelled.",
        409
      );
    }

    const cancelledAt = new Date();

    const result = await tx.order.updateMany({
      where: {
        id: orderId,
        userId,

        status: {
          in: ["PLACED", "ACCEPTED"],
        },
      },

      data: {
        status: "CANCELLED",
        cancelledAt,
        nextStatusAt: null,

        cancelReason:
          reason ?? "Cancelled by customer.",
      },
    });

    if (result.count !== 1) {
      throw new OrderError(
        "ORDER_STATUS_CHANGED",
        "Order status changed. Refresh and try again.",
        409
      );
    }

    await tx.orderEvent.create({
      data: {
        orderId,
        status: "CANCELLED",
        message: "Order cancelled by customer.",
      },
    });

    return {
      orderId,
      status: "CANCELLED",
      cancelledAt,
      message: "Your order has been cancelled.",
    };
  });
}