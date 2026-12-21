import type { RequestHandler } from "express";
import { prisma } from "../lib/prisma.js";
import { hashToken } from "../lib/security.js";

export interface AuthSession {
  userId: string;
  tokenId: string;
  tokenType: "WEB" | "MCP" | "EVAL";
}

export const requireWebAuth: RequestHandler = async (
  req,
  res,
  next
) => {
  res.setHeader("Cache-Control", "no-store");

  const authorization = req.headers.authorization;

  const match = authorization?.match(
    /^Bearer ([A-Za-z0-9_-]{43})$/i
  );

  const token = match?.[1];

  if (!token) {
    res.status(401).json({
      success: false,
      error: {
        code: "AUTH_REQUIRED",
        message: "A valid authentication token is required.",
      },
    });

    return;
  }

  const tokenHash = hashToken(token);

  const session = await prisma.accessToken.findUnique({
    where: {
      tokenHash,
    },

    select: {
      id: true,
      userId: true,
      type: true,
      expiresAt: true,
      revokedAt: true,

      user: {
        select: {
          isActive: true,
          isEvalUser: true,
        },
      },
    },
  });

  if (
    !session ||
    session.type !== "WEB" ||
    session.revokedAt !== null ||
    session.expiresAt <= new Date() ||
    !session.user.isActive ||
    session.user.isEvalUser
  ) {
    res.status(401).json({
      success: false,
      error: {
        code: "INVALID_TOKEN",
        message: "Authentication token is invalid or expired.",
      },
    });

    return;
  }

  const auth: AuthSession = {
    userId: session.userId,
    tokenId: session.id,
    tokenType: session.type,
  };

  res.locals.auth = auth;

  next();
};