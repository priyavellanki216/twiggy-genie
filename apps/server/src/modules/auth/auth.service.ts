import { prisma } from "../../lib/prisma.js";

import {
  hashPassword,
  verifyPassword,
  generateToken,
  hashToken,
  getTokenExpiry,
} from "../../lib/security.js";

import type {
  SignupInput,
  LoginInput,
} from "./auth.schema.js";

export async function signupUser(input: SignupInput) {
  const passwordHash = await hashPassword(input.password);

  const token = generateToken();
  const tokenHash = hashToken(token);
  const expiresAt = getTokenExpiry();

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,

      profile: {
        create: {
          diet: input.profile.diet,
          allergens: input.profile.allergens,
          city: input.profile.city,
          budget: input.profile.budget,
        },
      },

      cart: {
        create: {},
      },

      accessTokens: {
        create: {
          tokenHash,
          type: "WEB",
          expiresAt,
        },
      },
    },

    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,

      profile: {
        select: {
          diet: true,
          allergens: true,
          city: true,
          budget: true,
        },
      },
    },
  });

  return {
    user,
    token,
    expiresAt,
  };
}

// Used to perform password verification even when an
// account does not exist.
const dummyPasswordHash = hashPassword(generateToken());

export async function loginUser(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: {
      email: input.email,
    },

    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      isActive: true,
      isEvalUser: true,

      profile: {
        select: {
          diet: true,
          allergens: true,
          city: true,
          budget: true,
        },
      },
    },
  });

  const passwordHash =
    user?.passwordHash ?? (await dummyPasswordHash);

  const passwordMatches = await verifyPassword(
    passwordHash,
    input.password
  );

  if (
    !user ||
    !user.passwordHash ||
    !passwordMatches ||
    !user.isActive ||
    user.isEvalUser
  ) {
    return null;
  }

  const token = generateToken();
  const expiresAt = getTokenExpiry();

  await prisma.accessToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(token),
      type: "WEB",
      expiresAt,
    },
  });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      profile: user.profile,
    },
    token,
    expiresAt,
  };
}

export async function getCurrentUser(userId: string) {
  return prisma.user.findUnique({
    where: {
      id: userId,
    },

    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,

      profile: {
        select: {
          diet: true,
          allergens: true,
          city: true,
          budget: true,
        },
      },

      addresses: {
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

export async function logoutUser(
  userId: string,
  tokenId: string
): Promise<void> {
  await prisma.accessToken.updateMany({
    where: {
      id: tokenId,
      userId,
      revokedAt: null,
    },

    data: {
      revokedAt: new Date(),
    },
  });
}