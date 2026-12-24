import {
  isDeepStrictEqual,
} from "node:util";

import { z } from "zod";

import {
  prisma,
} from "../../lib/prisma.js";

import {
  hashToken,
} from "../../lib/security.js";

import {
  savePendingApproval,
  consumePendingApproval,
  clearPendingApproval,
  getPendingApprovalReference,
} from "./agent-approval.store.js";

import type {
  AgentApprovalContext,
} from "./agent-approval.js";

import type {
  AgentExecutionContext,
} from "./agent-mcp.client.js";

import {
  validateAgentCartOperation,
} from "./agent-commerce.js";

import type {
  AgentCartOperation,
} from "./agent-commerce.js";

// =====================================================
// AUTHENTICATED AGENT SESSION
// =====================================================

export async function createAgentContext(
  token: string,
  conversationId: string,
  authorizedOperation?: AgentCartOperation
) {
  if (
    typeof token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) {
    throw new Error("INVALID_AGENT_TOKEN");
  }

  if (
    !z.string().uuid().safeParse(
      conversationId
    ).success
  ) {
    throw new Error("INVALID_CONVERSATION_ID");
  }

  const session =
    await prisma.accessToken.findUnique({
      where: {
        tokenHash: hashToken(token),
      },

      select: {
        userId: true,

        type: true,

        expiresAt: true,

        revokedAt: true,

        user: {
  select: {
    isActive: true,

    isEvalUser: true,

    profile: {
      select: {
        allergens: true,
      },
    },
      },
    },
   },
    });

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt <= new Date() ||
    !session.user.isActive
  ) {
    throw new Error("INVALID_AGENT_SESSION");
  }

  const validCustomerToken =
    session.type === "MCP" &&
    !session.user.isEvalUser;

  const validEvaluationToken =
    session.type === "EVAL" &&
    session.user.isEvalUser;

  if (
    !validCustomerToken &&
    !validEvaluationToken
  ) {
    throw new Error("INVALID_AGENT_TOKEN_TYPE");
  }

  const conversation =
    await prisma.conversation.findFirst({
      where: {
        id: conversationId,

        userId: session.userId,
      },

      select: {
        id: true,
      },
    });

  if (!conversation) {
    throw new Error("CONVERSATION_NOT_FOUND");
  }

  const identity = {
    userId: session.userId,

    conversationId: conversation.id,
  };

  // The authorized operation must originate from
  // an independently verified customer action.
  //
  // Never pass model-generated arguments directly
  // as authorization.

  const allowedOperation =
    authorizedOperation === undefined
      ? undefined
      : validateAgentCartOperation(
          authorizedOperation
        );

  let cartAuthorizationConsumed = false;

  // ===================================================
  // CUSTOMER APPROVAL CONTEXT
  // ===================================================

  const approvalContext: AgentApprovalContext = {
    ...identity,

    token,

    consumePendingApproval:
      async (approvalRequestId) => {
        return consumePendingApproval(
          identity,
          approvalRequestId
        );
      },

    savePendingApproval:
      async (approval) => {
        return savePendingApproval(
          identity,
          approval
        );
      },
  };

  // ===================================================
  // MCP TOOL EXECUTION CONTEXT
  // ===================================================

  const executionContext: AgentExecutionContext = {
    ...identity,

    token,

    consumeCartAuthorization:
      async (operation) => {
        if (
          cartAuthorizationConsumed ||
          !allowedOperation
        ) {
          return false;
        }

        if (
          !isDeepStrictEqual(
            operation,
            allowedOperation
          )
        ) {
          return false;
        }

        cartAuthorizationConsumed = true;

        return true;
      },

    clearPendingApproval:
      async () => {
        await clearPendingApproval(
          identity
        );
      },

    savePendingApproval:
      async (approval) => {
        await savePendingApproval(
          identity,
          approval
        );
      },
  };

  // ===================================================
  // TRUSTED APPLICATION INTERFACE
  // ===================================================

  return {
    identity,

    executionContext,

    savedAllergens:
      session.user.profile?.allergens ?? [],

    approvalContext,

    getApprovalReference:
      async () => {
        return getPendingApprovalReference(
          identity
        );
      },

    clearApproval:
      async () => {
        await clearPendingApproval(
          identity
        );
      },
  };
}