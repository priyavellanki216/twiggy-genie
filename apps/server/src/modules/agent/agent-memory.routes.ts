import { Router } from "express";

import type {
  ErrorRequestHandler,
} from "express";

import { z } from "zod";

import {
  requireWebAuth,
} from "../../middleware/auth.middleware.js";

import type {
  AuthSession,
} from "../../middleware/auth.middleware.js";

import {
  AgentMemoryError,
  createAgentConversation,
  getAgentConversation,
  listAgentConversations,
  getConversationMessages,
} from "./agent-memory.service.js";

import {
  conversationIdSchema,
} from "./agent-memory.schema.js";

// =====================================================
// CONVERSATION ROUTER
// =====================================================

export const agentMemoryRouter = Router();

// Every conversation endpoint requires
// an authenticated web customer.
agentMemoryRouter.use(requireWebAuth);

// =====================================================
// PAGINATION VALIDATION
// =====================================================

const paginationSchema = z.object({
  limit: z.string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(
      z.number()
        .int()
        .min(1)
        .max(50)
    )
    .optional(),

  cursor: z.string()
    .uuid()
    .optional(),
}).strict();

// =====================================================
// CREATE A CONVERSATION
// POST /api/conversations
// =====================================================

agentMemoryRouter.post(
  "/",
  async (req, res) => {
    const auth =
      res.locals.auth as AuthSession;

    const conversation =
      await createAgentConversation(
        auth.userId,
        req.body ?? {}
      );

    res.status(201).json({
      success: true,

      data: conversation,
    });
  }
);

// =====================================================
// LIST CONVERSATIONS
// GET /api/conversations
// =====================================================

agentMemoryRouter.get(
  "/",
  async (req, res) => {
    const auth =
      res.locals.auth as AuthSession;

    const validation =
      paginationSchema.safeParse(
        req.query
      );

    if (!validation.success) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_PAGINATION",

          message:
            "Invalid conversation pagination parameters.",
        },
      });

      return;
    }

    const result =
      await listAgentConversations(
        auth.userId,
        validation.data
      );

    res.status(200).json({
      success: true,

      data: result,
    });
  }
);

// =====================================================
// GET CONVERSATION DETAILS
// GET /api/conversations/:conversationId
// =====================================================

agentMemoryRouter.get(
  "/:conversationId",
  async (req, res) => {
    const auth =
      res.locals.auth as AuthSession;

    const validation =
      conversationIdSchema.safeParse(
        req.params.conversationId
      );

    if (!validation.success) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_CONVERSATION_ID",

          message:
            "A valid conversation ID is required.",
        },
      });

      return;
    }

    const conversation =
      await getAgentConversation({
        userId: auth.userId,

        conversationId: validation.data,
      });

    res.status(200).json({
      success: true,

      data: conversation,
    });
  }
);

// =====================================================
// GET CONVERSATION MESSAGES
// GET /api/conversations/:conversationId/messages
// =====================================================

agentMemoryRouter.get(
  "/:conversationId/messages",
  async (req, res) => {
    const auth =
      res.locals.auth as AuthSession;

    const conversationValidation =
      conversationIdSchema.safeParse(
        req.params.conversationId
      );

    const paginationValidation =
      paginationSchema.safeParse(
        req.query
      );

    if (
      !conversationValidation.success ||
      !paginationValidation.success
    ) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_MESSAGE_REQUEST",

          message:
            "Invalid conversation or pagination parameters.",
        },
      });

      return;
    }

    const result =
      await getConversationMessages(
        {
          userId: auth.userId,

          conversationId:
            conversationValidation.data,
        },

        paginationValidation.data
      );

    res.status(200).json({
      success: true,

      data: result,
    });
  }
);

// =====================================================
// CONTROLLED CONVERSATION ERROR HANDLING
// =====================================================

const memoryErrorHandler: ErrorRequestHandler = (
  error,
  _req,
  res,
  next
) => {
  if (error instanceof AgentMemoryError) {
    res.status(error.statusCode).json({
      success: false,

      error: {
        code: error.code,

        message: error.message,
      },
    });

    return;
  }

  next(error);
};

agentMemoryRouter.use(memoryErrorHandler);