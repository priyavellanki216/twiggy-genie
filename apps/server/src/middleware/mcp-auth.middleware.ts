import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { prisma } from "../lib/prisma.js";
import { hashToken } from "../lib/security.js";

export interface McpAuthSession {
  userId: string;
  tokenId: string;
  tokenType: "MCP" | "EVAL";
}

function rejectAuthentication(
  res: Response,
  missingToken = false
): void {
  const challenge = missingToken
    ? 'Bearer realm="twiggy-mcp"'
    : 'Bearer realm="twiggy-mcp", error="invalid_token"';

  res.setHeader("WWW-Authenticate", challenge);
  res.setHeader("Cache-Control", "no-store");

  res.status(401).json({
    success: false,
    error: {
      code: missingToken
        ? "MCP_AUTH_REQUIRED"
        : "INVALID_MCP_TOKEN",
      message: missingToken
        ? "An MCP bearer token is required."
        : "The MCP token is invalid or expired.",
    },
  });
}

export async function requireMcpAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authorization = req.get("authorization");

    if (!authorization) {
      rejectAuthentication(res, true);
      return;
    }

    // Accept only Twiggy's generated bearer token format.
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(
      authorization
    );

    const token = match?.[1];

    if (!token) {
      rejectAuthentication(res);
      return;
    }

    // Look up the hashed token without storing the raw token.
    const accessToken = await prisma.accessToken.findUnique({
      where: {
        tokenHash: hashToken(token),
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
      !accessToken ||
      accessToken.revokedAt !== null ||
      accessToken.expiresAt.getTime() <= Date.now() ||
      !accessToken.user.isActive
    ) {
      rejectAuthentication(res);
      return;
    }

    // Web session tokens cannot access MCP directly.
    if (
      accessToken.type !== "MCP" &&
      accessToken.type !== "EVAL"
    ) {
      rejectAuthentication(res);
      return;
    }

    // Ensure token category matches the account category.
    if (
      (accessToken.type === "EVAL") !==
      accessToken.user.isEvalUser
    ) {
      rejectAuthentication(res);
      return;
    }

    // Identity is derived exclusively from the database.
    const session: McpAuthSession = {
      userId: accessToken.userId,
      tokenId: accessToken.id,
      tokenType: accessToken.type,
    };

    res.locals.mcpAuth = session;

    next();
  } catch (error: unknown) {
    next(error);
  }
}