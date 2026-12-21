import { prisma } from "../../lib/prisma.js";

import {
  generateToken,
  hashToken,
  getTokenExpiry,
} from "../../lib/security.js";

const MCP_TOKEN_LIFETIME_HOURS = 24;

export interface IssuedMcpToken {
  tokenId: string;
  token: string;
  tokenType: "Bearer";
  expiresAt: Date;
}

export async function issueMcpToken(
  userId: string
): Promise<IssuedMcpToken> {
  const token = generateToken();

  const tokenHash = hashToken(token);

  const expiresAt = getTokenExpiry(
    MCP_TOKEN_LIFETIME_HOURS
  );

  const accessToken = await prisma.accessToken.create({
    data: {
      userId,
      tokenHash,
      type: "MCP",
      expiresAt,
    },

    select: {
      id: true,
      expiresAt: true,
    },
  });

  return {
    tokenId: accessToken.id,
    token,
    tokenType: "Bearer",
    expiresAt: accessToken.expiresAt,
  };
}

export async function revokeMcpToken(
  userId: string,
  tokenId: string
): Promise<boolean> {
  const result = await prisma.accessToken.updateMany({
    where: {
      id: tokenId,
      userId,
      type: "MCP",
      revokedAt: null,
    },

    data: {
      revokedAt: new Date(),
    },
  });

  return result.count === 1;
}