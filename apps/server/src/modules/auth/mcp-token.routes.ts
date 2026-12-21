import { Router } from "express";
import { z } from "zod";

import {
  requireWebAuth,
  type AuthSession,
} from "../../middleware/auth.middleware.js";

import {
  issueMcpToken,
  revokeMcpToken,
} from "./mcp-token.service.js";

export const mcpTokenRouter = Router();

const emptyBodySchema = z.object({}).strict();

const tokenIdSchema = z.string().uuid();

// Issue a new MCP token.
mcpTokenRouter.post(
  "/",
  requireWebAuth,
  async (req, res) => {
    const auth = res.locals.auth as AuthSession;

    const parsed = emptyBodySchema.safeParse(
      req.body === undefined ? {} : req.body
    );

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: {
          code: "INVALID_MCP_TOKEN_INPUT",
          message:
            "Token issuance does not accept custom account details.",
        },
      });

      return;
    }

    const result = await issueMcpToken(auth.userId);

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");

    res.status(201).json({
      success: true,
      data: result,
    });
  }
);

// Revoke a customer-owned MCP token.
mcpTokenRouter.delete(
  "/:tokenId",
  requireWebAuth,
  async (req, res) => {
    const auth = res.locals.auth as AuthSession;

    const parsed = tokenIdSchema.safeParse(
      req.params.tokenId
    );

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: {
          code: "INVALID_MCP_TOKEN_ID",
          message: "A valid token ID is required.",
        },
      });

      return;
    }

    const revoked = await revokeMcpToken(
      auth.userId,
      parsed.data
    );

    if (!revoked) {
      res.status(404).json({
        success: false,
        error: {
          code: "MCP_TOKEN_NOT_FOUND",
          message: "The requested MCP token is unavailable.",
        },
      });

      return;
    }

    res.status(200).json({
      success: true,
      message: "MCP token revoked successfully.",
    });
  }
);