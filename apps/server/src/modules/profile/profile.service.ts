import { prisma } from "../../lib/prisma.js";

import type {
  Prisma,
} from "../../generated/prisma/client.js";

import type {
  UpdateProfileInput,
  AddressInput,
} from "./profile.schema.js";

export class ProfileError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 400
  ) {
    super(message);
    this.name = "ProfileError";
  }
}

// Serialize profile changes with cart operations.
async function lockCustomerCart(
  tx: Prisma.TransactionClient,
  userId: string
) {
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
    },
  });

  await tx.orderConfirmation.updateMany({
    where: {
      userId,
      cartId: cart.id,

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

  return cart;
}

// Retrieve the authenticated customer's profile.
export async function getProfile(userId: string) {
  return prisma.user.findUnique({
    where: {
      id: userId,
    },

    select: {
      id: true,
      name: true,
      email: true,

      profile: {
        select: {
          diet: true,
          allergens: true,
          city: true,
          budget: true,
        },
      },

      addresses: {
        orderBy: [
          { isDefault: "desc" },
          { createdAt: "desc" },
        ],

        select: {
          id: true,
          label: true,
          addressLine: true,
          city: true,
          latitude: true,
          longitude: true,
          isDefault: true,
        },
      },
    },
  });
}

// Update dietary preferences and budget.
export async function updateProfile(
  userId: string,
  input: UpdateProfileInput
) {
  return prisma.$transaction(async (tx) => {
    const cart = await lockCustomerCart(tx, userId);

    const currentProfile = await tx.profile.findUnique({
      where: {
        userId,
      },
    });

    if (!currentProfile) {
      throw new ProfileError(
        "PROFILE_NOT_FOUND",
        "Customer profile not found.",
        404
      );
    }

    if (
      input.city !== undefined &&
      input.city !== currentProfile.city
    ) {
      const itemCount = await tx.cartItem.count({
        where: {
          cartId: cart.id,
        },
      });

      if (itemCount > 0) {
        throw new ProfileError(
          "CART_NOT_EMPTY",
          "Clear your cart before changing your city.",
          409
        );
      }

      // Clear the old city's default address selection.
      await tx.address.updateMany({
        where: {
          userId,
          isDefault: true,
        },

        data: {
          isDefault: false,
        },
      });
    }

    return tx.profile.update({
      where: {
        userId,
      },

      data: input,

      select: {
        diet: true,
        allergens: true,
        city: true,
        budget: true,
      },
    });
  });
}

// Save a new default delivery address.
export async function addAddress(
  userId: string,
  input: AddressInput
) {
  return prisma.$transaction(async (tx) => {
    await lockCustomerCart(tx, userId);

    const profile = await tx.profile.findUnique({
      where: {
        userId,
      },

      select: {
        city: true,
      },
    });

    if (!profile) {
      throw new ProfileError(
        "PROFILE_NOT_FOUND",
        "Customer profile not found.",
        404
      );
    }

    if (profile.city !== input.city) {
      throw new ProfileError(
        "ADDRESS_CITY_MISMATCH",
        "Delivery address must match your profile city.",
        400
      );
    }

    // Remove previous default selection.
    await tx.address.updateMany({
      where: {
        userId,
        isDefault: true,
      },

      data: {
        isDefault: false,
      },
    });

    return tx.address.create({
      data: {
        userId,
        label: input.label,
        addressLine: input.addressLine,
        city: input.city,
        latitude: input.latitude,
        longitude: input.longitude,
        isDefault: true,
      },

      select: {
        id: true,
        label: true,
        addressLine: true,
        city: true,
        latitude: true,
        longitude: true,
        isDefault: true,
      },
    });
  });
}