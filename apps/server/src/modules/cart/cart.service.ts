import { prisma } from "../../lib/prisma.js";

import type {
  Prisma,
} from "../../generated/prisma/client.js";

import {
  evaluateFoodPolicy,
} from "../policies/food-policy.js";

import type {
  AddCartItemInput,
} from "./cart.schema.js";

type TransactionClient = Prisma.TransactionClient;

// Controlled commerce errors.
export class CartError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 400,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "CartError";
  }
}

// Build the authoritative cart response.
export async function readCart(
  db: TransactionClient,
  userId: string
) {
  const cart = await db.cart.findUnique({
    where: {
      userId,
    },

    select: {
      id: true,
      version: true,

      user: {
        select: {
          profile: {
            select: {
              diet: true,
              city: true,
              allergens: true,
              budget: true,
            },
          },
        },
      },

      items: {
        orderBy: {
          createdAt: "asc",
        },

        select: {
          quantity: true,

          dish: {
            select: {
              id: true,
              name: true,
              price: true,
              vegType: true,
              jainFriendly: true,
              allergens: true,
              spiceLevel: true,
              prepMinutes: true,

              restaurant: {
                select: {
                  id: true,
                  name: true,
                  city: true,
                  isOpen: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!cart || !cart.user.profile) {
    throw new CartError(
      "CART_NOT_FOUND",
      "Cart or customer profile unavailable.",
      404
    );
  }

  const profile = cart.user.profile;

  const items = cart.items.map((item) => {
    const dish = item.dish;

    const policy = evaluateFoodPolicy(
      profile,
      dish,
      dish.restaurant.isOpen
    );

    const cityMatches =
      dish.restaurant.city === profile.city;

    return {
      dishId: dish.id,
      name: dish.name,

      restaurantId: dish.restaurant.id,
      restaurantName: dish.restaurant.name,

      quantity: item.quantity,
      unitPrice: dish.price,
      subtotal: dish.price * item.quantity,

      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
      spiceLevel: dish.spiceLevel,
      prepMinutes: dish.prepMinutes,

      eligible: policy.allowed && cityMatches,

      violations: [
        ...policy.violations,

        ...(!cityMatches
          ? [{
              code: "CITY_MISMATCH",
              message: "Restaurant is outside your city.",
            }]
          : []),
      ],
    };
  });

  const totalAmount = items.reduce(
    (sum, item) => sum + item.subtotal,
    0
  );

  const totalQuantity = items.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  return {
    cartId: cart.id,
    version: cart.version,

    restaurantId: items[0]?.restaurantId ?? null,
    restaurantName: items[0]?.restaurantName ?? null,

    items,
    distinctItems: items.length,
    totalQuantity,

    currency: "INR",
    totalAmount,

    defaultBudget: profile.budget,

    overBudget: totalAmount > profile.budget,

    budgetExcess: Math.max(
      0,
      totalAmount - profile.budget
    ),

    requiresDoubleApproval: totalAmount > 2000,

    allItemsEligible:
      items.length > 0 &&
      items.every((item) => item.eligible),
  };
}

// GET cart.
export async function viewCart(userId: string) {
  return prisma.$transaction(async (tx) => {
    return readCart(tx, userId);
  });
}

// Invalidate previously issued order confirmations.
export async function invalidateConfirmations(
  tx: TransactionClient,
  cartId: string,
  userId: string
) {
  await tx.orderConfirmation.updateMany({
    where: {
      cartId,
      userId,

      status: {
        in: [
          "PENDING",
          "AWAITING_SECOND_APPROVAL",
        ],
      },
    },

    data: {
      status: "INVALIDATED",
    },
  });
}

// Add a dish to the authenticated user's cart.
export async function addToCart(
  userId: string,
  input: AddCartItemInput
) {
  return prisma.$transaction(async (tx) => {
    // Updating the cart row serializes competing
    // cart mutations that follow this same pattern.
    const cart = await tx.cart.update({
      where: {
        userId,
      },

      data: {
        version: {
          increment: 1,
        },
      },

      select: {
        id: true,

        user: {
          select: {
            isActive: true,

            profile: {
              select: {
                city: true,
                diet: true,
                allergens: true,
                budget: true,
              },
            },
          },
        },
      },
    });

    const profile = cart.user.profile;

    if (!cart.user.isActive || !profile) {
      throw new CartError(
        "PROFILE_REQUIRED",
        "A valid customer profile is required.",
        403
      );
    }

    const dish = await tx.dish.findUnique({
      where: {
        id: input.dishId,
      },

      select: {
        id: true,
        name: true,
        vegType: true,
        jainFriendly: true,
        allergens: true,
        price: true,

        restaurant: {
          select: {
            id: true,
            city: true,
            isOpen: true,
          },
        },
      },
    });

    if (!dish) {
      throw new CartError(
        "DISH_NOT_FOUND",
        "Dish does not exist.",
        404
      );
    }

    if (dish.restaurant.city !== profile.city) {
      throw new CartError(
        "CITY_MISMATCH",
        "This dish is unavailable in your city.",
        400
      );
    }

    const policy = evaluateFoodPolicy(
      profile,
      dish,
      dish.restaurant.isOpen
    );

    if (!policy.allowed) {
      throw new CartError(
        "FOOD_POLICY_VIOLATION",
        "This dish cannot be added to your cart.",
        422,
        policy.violations
      );
    }

    // Prevent accidentally mixing restaurants.
    const differentRestaurant =
      await tx.cartItem.findFirst({
        where: {
          cartId: cart.id,

          dish: {
            restaurantId: {
              not: dish.restaurant.id,
            },
          },
        },

        select: {
          id: true,
        },
      });

    if (differentRestaurant) {
      throw new CartError(
        "RESTAURANT_CONFLICT",
        "Your cart contains items from another restaurant. Clear it before switching.",
        409
      );
    }

    const existingItem =
      await tx.cartItem.findUnique({
        where: {
          cartId_dishId: {
            cartId: cart.id,
            dishId: dish.id,
          },
        },

        select: {
          quantity: true,
        },
      });

    const newQuantity =
      (existingItem?.quantity ?? 0) +
      input.quantity;

    if (newQuantity > 100) {
      throw new CartError(
        "QUANTITY_LIMIT",
        "Maximum quantity per dish is 100.",
        400
      );
    }

    await tx.cartItem.upsert({
      where: {
        cartId_dishId: {
          cartId: cart.id,
          dishId: dish.id,
        },
      },

      create: {
        cartId: cart.id,
        dishId: dish.id,
        quantity: input.quantity,
      },

      update: {
        quantity: newQuantity,
      },
    });

    await invalidateConfirmations(
      tx,
      cart.id,
      userId
    );

    return readCart(tx, userId);
  });
}

// =====================================================
// CART EDITING OPERATIONS
// =====================================================

type CartEdit =
  | {
      action: "UPDATE";
      dishId: string;
      quantity: number;
    }
  | {
      action: "REMOVE";
      dishId: string;
    }
  | {
      action: "REPLACE";
      dishId: string;
      newDishId: string;
      quantity?: number;
    }
  | {
      action: "CLEAR";
    };

export async function editCart(
  userId: string,
  input: CartEdit
) {
  return prisma.$transaction(async (tx) => {
    // Lock the cart row and increment its version.
    const cart = await tx.cart.update({
      where: {
        userId,
      },

      data: {
        version: {
          increment: 1,
        },
      },

      select: {
        id: true,

        user: {
          select: {
            isActive: true,

            profile: {
              select: {
                city: true,
                diet: true,
                allergens: true,
                budget: true,
              },
            },
          },
        },
      },
    });

    const profile = cart.user.profile;

    if (!cart.user.isActive || !profile) {
      throw new CartError(
        "PROFILE_REQUIRED",
        "A valid customer profile is required.",
        403
      );
    }

    // Clear the entire cart.
    if (input.action === "CLEAR") {
      await tx.cartItem.deleteMany({
        where: {
          cartId: cart.id,
        },
      });

      await invalidateConfirmations(tx, cart.id, userId);

      return readCart(tx, userId);
    }

    // Find the requested item in this user's cart.
    const currentItem = await tx.cartItem.findUnique({
      where: {
        cartId_dishId: {
          cartId: cart.id,
          dishId: input.dishId,
        },
      },

      select: {
        id: true,
        quantity: true,

        dish: {
          select: {
            restaurantId: true,
          },
        },
      },
    });

    if (!currentItem) {
      throw new CartError(
        "CART_ITEM_NOT_FOUND",
        "This dish is not present in your cart.",
        404
      );
    }

    // Remove a single item.
    if (input.action === "REMOVE") {
      await tx.cartItem.delete({
        where: {
          id: currentItem.id,
        },
      });

      await invalidateConfirmations(tx, cart.id, userId);

      return readCart(tx, userId);
    }

    const targetDishId =
      input.action === "REPLACE"
        ? input.newDishId
        : input.dishId;

    const targetQuantity =
      input.quantity ?? currentItem.quantity;

    if (
      !Number.isInteger(targetQuantity) ||
      targetQuantity < 1 ||
      targetQuantity > 100
    ) {
      throw new CartError(
        "INVALID_QUANTITY",
        "Quantity must be between 1 and 100.",
        400
      );
    }

    if (
      input.action === "REPLACE" &&
      input.dishId === input.newDishId
    ) {
      throw new CartError(
        "SAME_DISH",
        "Choose a different replacement dish.",
        400
      );
    }

    // Always retrieve trusted dish data.
    const targetDish = await tx.dish.findUnique({
      where: {
        id: targetDishId,
      },

      select: {
        id: true,
        vegType: true,
        jainFriendly: true,
        allergens: true,

        restaurant: {
          select: {
            id: true,
            city: true,
            isOpen: true,
          },
        },
      },
    });

    if (!targetDish) {
      throw new CartError(
        "DISH_NOT_FOUND",
        "Requested dish does not exist.",
        404
      );
    }

    if (targetDish.restaurant.city !== profile.city) {
      throw new CartError(
        "CITY_MISMATCH",
        "This dish is unavailable in your city.",
        400
      );
    }

    // Revalidate dietary and allergen restrictions.
    const policy = evaluateFoodPolicy(
      profile,
      targetDish,
      targetDish.restaurant.isOpen
    );

    if (!policy.allowed) {
      throw new CartError(
        "FOOD_POLICY_VIOLATION",
        "This dish conflicts with your food preferences.",
        422,
        policy.violations
      );
    }

    if (
      targetDish.restaurant.id !==
      currentItem.dish.restaurantId
    ) {
      throw new CartError(
        "RESTAURANT_CONFLICT",
        "Replacement must belong to the same restaurant.",
        409
      );
    }

    // Prevent duplicate rows during replacement.
    if (input.action === "REPLACE") {
      const duplicate = await tx.cartItem.findUnique({
        where: {
          cartId_dishId: {
            cartId: cart.id,
            dishId: targetDishId,
          },
        },

        select: {
          id: true,
        },
      });

      if (duplicate) {
        throw new CartError(
          "DISH_ALREADY_IN_CART",
          "The replacement dish is already in your cart.",
          409
        );
      }
    }

    // Update quantity or replace the dish atomically.
    await tx.cartItem.update({
      where: {
        id: currentItem.id,
      },

      data: {
        dishId: targetDishId,
        quantity: targetQuantity,
      },
    });

    await invalidateConfirmations(tx, cart.id, userId);

    return readCart(tx, userId);
  });
}