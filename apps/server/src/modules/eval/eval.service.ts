import { prisma } from "../../lib/prisma.js";

import {
  generateToken,
  hashToken,
  getTokenExpiry,
} from "../../lib/security.js";

import { CITY_CENTERS } from "../../lib/cities.js";

import type {
  ProfileInput,
} from "../auth/auth.schema.js";

export async function createEvaluationUser(
  profile: ProfileInput
): Promise<{ token: string }> {
  const token = generateToken();

  const tokenHash = hashToken(token);

  const expiresAt = getTokenExpiry(24);

  const location = CITY_CENTERS[profile.city];

  await prisma.user.create({
    data: {
      name: "Evaluation User",
      isEvalUser: true,
      isActive: true,

      profile: {
        create: {
          diet: profile.diet,
          allergens: profile.allergens,
          city: profile.city,
          budget: profile.budget,
        },
      },

      addresses: {
        create: {
          label: "Evaluation Address",
          addressLine: `Simulated delivery location, ${profile.city}`,
          city: profile.city,
          latitude: location.latitude,
          longitude: location.longitude,
          isDefault: true,
        },
      },

      cart: {
        create: {},
      },

      accessTokens: {
        create: {
          tokenHash,
          type: "EVAL",
          expiresAt,
        },
      },
    },

    select: {
      id: true,
    },
  });

  return { token };
}