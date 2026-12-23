import {
  Router,
} from "express";

import type {
  Request,
  Response,
} from "express";

import { z } from "zod";

import {
  rateLimit,
} from "express-rate-limit";

import {
  requireMcpAuth,
} from "../../middleware/mcp-auth.middleware.js";

import type {
  McpAuthSession,
} from "../../middleware/mcp-auth.middleware.js";

import {
  getAgentConfig,
} from "./agent.config.js";

import {
  runAgentLoop,
  AgentLoopError,
} from "./agent-loop.js";

import type {
  AgentLoopResult,
} from "./agent-loop.js";

import {
  AgentMemoryError,
  createAgentConversation,
  getAgentConversation,
} from "./agent-memory.service.js";

import {
  OpenRouterError,
} from "./agent-openrouter.js";

import {
  AgentMcpError,
} from "./agent-mcp.client.js";

// =====================================================
// AGENT CHAT ROUTER
// =====================================================

export const agentChatRouter = Router();

// =====================================================
// AUTHENTICATED RATE LIMITING
// =====================================================

const agentRateLimiter = rateLimit({
  windowMs: 60 * 1000,

  limit: 30,

  standardHeaders: true,

  legacyHeaders: false,

  keyGenerator: (_req, res) => {
    const session =
      res.locals.mcpAuth as McpAuthSession;

    return session.userId;
  },

  handler: (_req, res) => {
    res.status(429).json({
      success: false,

      error: {
        code: "AGENT_RATE_LIMITED",

        message:
          "Too many chat requests. Please wait a moment.",
      },
    });
  },
});

// =====================================================
// STRICT REQUEST VALIDATION
// =====================================================

function createChatRequestSchema() {
  const config = getAgentConfig();

  return z.object({
    message: z.string()
      .trim()
      .min(1)
      .max(config.maxMessageLength),

    conversationId: z.string()
      .uuid()
      .optional(),

    approvalRequestId: z.string()
      .uuid()
      .optional(),
  }).strict().refine(
    (input) =>
      !input.approvalRequestId ||
      Boolean(input.conversationId),

    {
      message:
        "An approval requires its original conversation.",

      path: ["conversationId"],
    }
  );
}

type ChatRequest = z.infer<
  ReturnType<typeof createChatRequestSchema>
>;

// =====================================================
// AUTHENTICATED REQUEST CONTEXT
// =====================================================

interface ChatContext {
  token: string;

  userId: string;

  conversationId: string;
}

async function resolveChatContext(
  req: Request,
  res: Response,
  input: ChatRequest
): Promise<ChatContext> {
  const session =
    res.locals.mcpAuth as
      | McpAuthSession
      | undefined;

  if (!session) {
    throw new AgentLoopError(
      "AUTHENTICATION_REQUIRED",
      "Authentication is required."
    );
  }

  const authorization =
    req.get("authorization");

  const match =
    authorization?.match(
      /^Bearer ([A-Za-z0-9_-]{43})$/i
    );

  const token = match?.[1];

  if (!token) {
    throw new AgentLoopError(
      "AUTHENTICATION_REQUIRED",
      "Authentication is required."
    );
  }

  let conversationId: string;

  if (input.conversationId) {
    // Verify customer ownership before continuing.
    await getAgentConversation({
      userId: session.userId,

      conversationId:
        input.conversationId,
    });

    conversationId =
      input.conversationId;
  } else {
    const conversation =
      await createAgentConversation(
        session.userId
      );

    conversationId = conversation.id;
  }

  return {
    token,

    userId: session.userId,

    conversationId,
  };
}

// =====================================================
// SAFE CUSTOMER-FACING RESULT
// =====================================================

function serializeChatResult(
  result: AgentLoopResult
) {
  return {
    conversationId:
      result.conversationId,

    message: result.message,

    status: result.status,

    toolsUsed: result.toolsUsed,

    ...(result.approvalRequestId
      ? {
          approvalRequestId:
            result.approvalRequestId,
        }
      : {}),

    ...(result.orderId
      ? {
          orderId: result.orderId,
        }
      : {}),

    metrics: {
      iterations:
        result.metrics.iterations,

      toolCalls:
        result.metrics.toolCalls,

      latencyMs:
        result.metrics.latencyMs,

      totalTokens:
        result.metrics.totalTokens,

      totalCostUsd:
        result.metrics.totalCostUsd,

      toolTrace:
        result.metrics.toolTrace.map(
          (entry) => ({
            toolName: entry.toolName,

            success: entry.success,

            latencyMs: entry.latencyMs,

            ...(entry.errorCode
              ? {
                  errorCode: entry.errorCode,
                }
              : {}),
          })
        ),
    },
  };
}

// =====================================================
// CONTROLLED ERROR RESPONSES
// =====================================================

interface ChatErrorResponse {
  statusCode: number;

  code: string;

  message: string;
}

function normalizeChatError(
  error: unknown
): ChatErrorResponse {
  if (error instanceof AgentMemoryError) {
    return {
      statusCode: error.statusCode,

      code: error.code,

      message: error.message,
    };
  }

  if (error instanceof OpenRouterError) {
    if (error.code === "AI_RATE_LIMITED") {
      return {
        statusCode: 429,

        code: error.code,

        message:
          "The AI service is temporarily rate limited.",
      };
    }

    if (error.code === "AI_TIMEOUT") {
      return {
        statusCode: 504,

        code: error.code,

        message:
          "The AI service took too long to respond.",
      };
    }

    return {
      statusCode: 503,

      code: error.code,

      message:
        "The AI assistant is temporarily unavailable.",
    };
  }

  if (error instanceof AgentMcpError) {
    return {
      statusCode: 503,

      code: error.code,

      message:
        "The commerce service is temporarily unavailable.",
    };
  }

  if (error instanceof AgentLoopError) {
    return {
      statusCode:
        error.code === "AUTHENTICATION_REQUIRED"
          ? 401
          : 400,

      code: error.code,

      message: error.message,
    };
  }

  if (error instanceof Error) {
    if (
      error.message === "INVALID_AGENT_SESSION" ||
      error.message === "INVALID_AGENT_TOKEN" ||
      error.message === "INVALID_AGENT_TOKEN_TYPE"
    ) {
      return {
        statusCode: 401,

        code: "INVALID_AGENT_SESSION",

        message:
          "Your authentication session is unavailable.",
      };
    }

    if (
      error.message === "CONVERSATION_NOT_FOUND"
    ) {
      return {
        statusCode: 404,

        code: "CONVERSATION_NOT_FOUND",

        message:
          "The requested conversation is unavailable.",
      };
    }
  }

  return {
    statusCode: 500,

    code: "AGENT_INTERNAL_ERROR",

    message:
      "Unable to complete your request.",
  };
}

// =====================================================
// JSON ERROR RESPONSE
// =====================================================

function sendChatError(
  res: Response,
  error: unknown
): void {
  const normalized = normalizeChatError(
    error
  );

  res.status(normalized.statusCode).json({
    success: false,

    error: {
      code: normalized.code,

      message: normalized.message,
    },
  });
}

// =====================================================
// SERVER-SENT EVENT WRITER
// =====================================================

function writeEvent(
  res: Response,
  event: string,
  data: unknown
): void {
  if (
    res.writableEnded ||
    res.destroyed
  ) {
    return;
  }

  res.write(
    `event: ${event}\n` +
    `data: ${JSON.stringify(data)}\n\n`
  );
}

// =====================================================
// AUTHENTICATION
// =====================================================

agentChatRouter.use(requireMcpAuth);

agentChatRouter.use(agentRateLimiter);

// =====================================================
// STANDARD JSON CHAT
// POST /api/agent/chat
// =====================================================

agentChatRouter.post(
  "/chat",

  async (req, res) => {
    const validation =
      createChatRequestSchema().safeParse(
        req.body
      );

    if (!validation.success) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_CHAT_INPUT",

          message:
            "A valid customer message is required.",
        },
      });

      return;
    }

    const input = validation.data;

    const controller = new AbortController();

    res.once("close", () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    try {
      const context = await resolveChatContext(
        req,
        res,
        input
      );

      const result = await runAgentLoop({
        token: context.token,

        conversationId:
          context.conversationId,

        message: input.message,

        signal: controller.signal,

        ...(input.approvalRequestId
          ? {
              approvalRequestId:
                input.approvalRequestId,
            }
          : {}),
      });

      if (
        controller.signal.aborted ||
        res.destroyed
      ) {
        return;
      }

      res.status(200).json({
        success: true,

        data: serializeChatResult(
          result
        ),
      });
    } catch (error: unknown) {
      if (
        !res.headersSent &&
        !res.destroyed
      ) {
        sendChatError(res, error);
      }
    }
  }
);

// =====================================================
// STREAMING CHAT
// POST /api/agent/chat/stream
// =====================================================

agentChatRouter.post(
  "/chat/stream",

  async (req, res) => {
    const validation =
      createChatRequestSchema().safeParse(
        req.body
      );

    if (!validation.success) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_CHAT_INPUT",

          message:
            "A valid customer message is required.",
        },
      });

      return;
    }

    const input = validation.data;

    const controller = new AbortController();

    let heartbeat:
      | ReturnType<typeof setInterval>
      | undefined;

    res.once("close", () => {
      if (heartbeat) {
        clearInterval(heartbeat);
      }

      if (!res.writableEnded) {
        controller.abort();
      }
    });

    try {
      const context = await resolveChatContext(
        req,
        res,
        input
      );

      if (
        controller.signal.aborted ||
        res.destroyed
      ) {
        return;
      }

      // Configure the SSE response.
      res.status(200);

      res.setHeader(
        "Content-Type",
        "text/event-stream; charset=utf-8"
      );

      res.setHeader(
        "Cache-Control",
        "no-cache, no-store, no-transform"
      );

      res.setHeader(
        "X-Accel-Buffering",
        "no"
      );

      res.flushHeaders();

      writeEvent(
        res,
        "conversation",
        {
          conversationId:
            context.conversationId,
        }
      );

      writeEvent(
        res,
        "status",
        {
          state: "PROCESSING",

          message:
            "Genie is processing your request.",
        }
      );

      // Keep the connection active during inference.
      heartbeat = setInterval(() => {
        if (
          !res.writableEnded &&
          !res.destroyed
        ) {
          res.write(": keep-alive\n\n");
        }
      }, 15000);

      const result = await runAgentLoop({
        token: context.token,

        conversationId:
          context.conversationId,

        message: input.message,

        signal: controller.signal,

        ...(input.approvalRequestId
          ? {
              approvalRequestId:
                input.approvalRequestId,
            }
          : {}),

        onToolStart: (toolName) => {
          writeEvent(
            res,
            "tool_start",
            {
              toolName,

              state: "RUNNING",
            }
          );
        },

        onToolComplete: (trace) => {
          writeEvent(
            res,
            "tool_complete",
            {
              toolName: trace.toolName,

              success: trace.success,

              latencyMs: trace.latencyMs,

              ...(trace.errorCode
                ? {
                    errorCode:
                      trace.errorCode,
                  }
                : {}),
            }
          );
        },
      });

      if (
        controller.signal.aborted ||
        res.destroyed
      ) {
        return;
      }

      // Return the final verified response.
      writeEvent(
        res,
        "result",
        serializeChatResult(result)
      );

      writeEvent(
        res,
        "done",
        {
          completed: true,

          status: result.status,
        }
      );
    } catch (error: unknown) {
      if (
        controller.signal.aborted ||
        res.destroyed
      ) {
        return;
      }

      const normalized =
        normalizeChatError(error);

      if (!res.headersSent) {
        sendChatError(res, error);

        return;
      }

      writeEvent(
        res,
        "error",
        {
          code: normalized.code,

          message: normalized.message,
        }
      );

      writeEvent(
        res,
        "done",
        {
          completed: false,
        }
      );
    } finally {
      if (heartbeat) {
        clearInterval(heartbeat);
      }

      if (
        res.headersSent &&
        !res.writableEnded &&
        !res.destroyed
      ) {
        res.end();
      }
    }
  }
);