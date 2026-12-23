import {
  MessageRole,
} from "../../generated/prisma/client.js";

import {
  prisma,
} from "../../lib/prisma.js";

import {
  getAgentConfig,
} from "./agent.config.js";

import {
  conversationContextSchema,
  conversationUserIdSchema,
  createConversationSchema,
  createHistoryRequestSchema,
  conversationListSchema,
  createConversationTurnSchema,
} from "./agent-memory.schema.js";

import type {
  ConversationContext,
} from "./agent-memory.schema.js";

import type {
  AgentMessage,
} from "./agent.types.js";

// =====================================================
// CONTROLLED CONVERSATION ERRORS
// =====================================================

export class AgentMemoryError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 400
  ) {
    super(message);

    this.name = "AgentMemoryError";
  }
}

// =====================================================
// PRISMA MESSAGE ROLE RESOLUTION
// =====================================================

// Resolve roles using the generated Prisma enum.
// Avoid assuming uppercase or lowercase enum values.

function resolveMessageRole(
  candidates: readonly string[]
): MessageRole {
  const availableRoles = Object.values(MessageRole);

  const matchedRole = availableRoles.find(
    (role) =>
      candidates.includes(
        role.toUpperCase()
      )
  );

  if (!matchedRole) {
    throw new AgentMemoryError(
      "MESSAGE_ROLE_UNAVAILABLE",
      "The required conversation role is unavailable.",
      500
    );
  }

  return matchedRole;
}

function getCustomerRole(): MessageRole {
  return resolveMessageRole([
    "USER",
    "CUSTOMER",
  ]);
}

function getAssistantRole(): MessageRole {
  return resolveMessageRole([
    "ASSISTANT",
    "AI",
  ]);
}

// =====================================================
// CUSTOMER ID VALIDATION
// =====================================================

function validateCustomerId(
  userId: string
): string {
  const validation =
    conversationUserIdSchema.safeParse(
      userId
    );

  if (!validation.success) {
    throw new AgentMemoryError(
      "INVALID_CUSTOMER",
      "An authenticated customer is required.",
      401
    );
  }

  return validation.data;
}

// =====================================================
// CONVERSATION CONTEXT VALIDATION
// =====================================================

function validateConversationContext(
  context: ConversationContext
): ConversationContext {
  const validation =
    conversationContextSchema.safeParse(
      context
    );

  if (!validation.success) {
    throw new AgentMemoryError(
      "INVALID_CONVERSATION_CONTEXT",
      "The conversation reference is invalid.",
      400
    );
  }

  return validation.data;
}

// =====================================================
// SENSITIVE INFORMATION REDACTION
// =====================================================

// Defense in depth for recognizable credentials
// accidentally included in free-text messages.
//
// Structured authentication and confirmation objects
// must never be supplied to this function.

export function redactSensitiveMessage(
  content: string
): string {
  return content

    // Bearer authorization headers.
    .replace(
      /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
      "[REDACTED_AUTHORIZATION]"
    )

    // PostgreSQL connection strings.
    .replace(
      /postgres(?:ql)?:\/\/[^\s"'<>]+/gi,
      "[REDACTED_DATABASE_URL]"
    )

    // Common API key formats.
    .replace(
      /\bsk-[A-Za-z0-9_-]{16,}\b/g,
      "[REDACTED_API_KEY]"
    )

    // Twiggy 43-character base64url tokens.
    .replace(
      /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g,
      "[REDACTED_TOKEN]"
    )

    // Explicitly labelled sensitive fields.
    .replace(
      /(["']?(?:password|api[_-]?key|access[_-]?token|confirmation[_-]?id|second[_-]?approval[_-]?id|token[_-]?hash)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,}]+)/gi,
      "$1[REDACTED]"
    )

    .trim();
}

// =====================================================
// CONVERSATION TITLE GENERATION
// =====================================================

// Generate a short title from the customer's
// initial message without calling an AI provider.

export function generateConversationTitle(
  message: string
): string {
  const cleaned = redactSensitiveMessage(
    message
  )
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return "New conversation";
  }

  const characters = Array.from(cleaned);

  if (characters.length <= 60) {
    return cleaned;
  }

  return (
    characters.slice(0, 57).join("") + "..."
  );
}

// =====================================================
// CREATE A CUSTOMER CONVERSATION
// =====================================================

export async function createAgentConversation(
  userId: string,
  input: unknown = {}
) {
  const authenticatedUserId =
    validateCustomerId(userId);

  const validation =
    createConversationSchema.safeParse(
      input
    );

  if (!validation.success) {
    throw new AgentMemoryError(
      "INVALID_CONVERSATION_INPUT",
      "The conversation details are invalid."
    );
  }

  const customer = await prisma.user.findFirst({
    where: {
      id: authenticatedUserId,

      isActive: true,
    },

    select: {
      id: true,
    },
  });

  if (!customer) {
    throw new AgentMemoryError(
      "CUSTOMER_UNAVAILABLE",
      "The customer account is unavailable.",
      401
    );
  }

  const title = validation.data.title
    ? generateConversationTitle(
        validation.data.title
      )
    : null;

  return prisma.conversation.create({
    data: {
      userId: authenticatedUserId,

      title,
    },

    select: {
      id: true,

      title: true,

      createdAt: true,

      updatedAt: true,
    },
  });
}

// =====================================================
// RETRIEVE A CUSTOMER-OWNED CONVERSATION
// =====================================================

export async function getAgentConversation(
  context: ConversationContext
) {
  const verified =
    validateConversationContext(context);

  const conversation =
    await prisma.conversation.findFirst({
      where: {
        id: verified.conversationId,

        userId: verified.userId,

        user: {
          isActive: true,
        },
      },

      select: {
        id: true,

        title: true,

        createdAt: true,

        updatedAt: true,

        _count: {
          select: {
            messages: true,
          },
        },
      },
    });

  if (!conversation) {
    throw new AgentMemoryError(
      "CONVERSATION_NOT_FOUND",
      "The requested conversation is unavailable.",
      404
    );
  }

  return {
    id: conversation.id,

    title: conversation.title,

    createdAt: conversation.createdAt,

    updatedAt: conversation.updatedAt,

    messageCount:
      conversation._count.messages,
  };
}

// =====================================================
// LIST CUSTOMER CONVERSATIONS
// =====================================================

export async function listAgentConversations(
  userId: string,
  input: unknown = {}
) {
  const authenticatedUserId =
    validateCustomerId(userId);

  const validation =
    conversationListSchema.safeParse(
      input
    );

  if (!validation.success) {
    throw new AgentMemoryError(
      "INVALID_CONVERSATION_LIST",
      "The conversation list request is invalid."
    );
  }

  const {
    limit,
    cursor,
  } = validation.data;

  // Verify cursor ownership before pagination.
  if (cursor) {
    await getAgentConversation({
      userId: authenticatedUserId,

      conversationId: cursor,
    });
  }

  const conversations =
    await prisma.conversation.findMany({
      where: {
        userId: authenticatedUserId,

        user: {
          isActive: true,
        },
      },

      orderBy: [
        {
          updatedAt: "desc",
        },
        {
          id: "desc",
        },
      ],

      take: limit + 1,

      ...(cursor
        ? {
            cursor: {
              id: cursor,
            },

            skip: 1,
          }
        : {}),

      select: {
        id: true,

        title: true,

        createdAt: true,

        updatedAt: true,

        _count: {
          select: {
            messages: true,
          },
        },
      },
    });

  const hasMore = conversations.length > limit;

  const visibleConversations =
    conversations.slice(0, limit);

  const lastConversation =
    visibleConversations.at(-1);

  return {
    conversations: visibleConversations.map(
      (conversation) => ({
        id: conversation.id,

        title: conversation.title,

        createdAt: conversation.createdAt,

        updatedAt: conversation.updatedAt,

        messageCount:
          conversation._count.messages,
      })
    ),

    count: visibleConversations.length,

    hasMore,

    nextCursor:
      hasMore && lastConversation
        ? lastConversation.id
        : null,
  };
}

// =====================================================
// LOAD RECENT AI CONVERSATION HISTORY
// =====================================================

// Only customer and assistant messages are supplied
// to the AI model.
//
// System instructions and approval credentials
// must never be reconstructed from historical data.

export async function loadAgentHistory(
  context: ConversationContext,
  limit?: number
): Promise<AgentMessage[]> {
  const verified =
    validateConversationContext(context);

  const config = getAgentConfig();

  const validation =
    createHistoryRequestSchema().safeParse({
      conversationId:
        verified.conversationId,

      limit:
        limit ?? config.maxHistoryMessages,
    });

  if (!validation.success) {
    throw new AgentMemoryError(
      "INVALID_HISTORY_REQUEST",
      "The conversation history request is invalid."
    );
  }

  await getAgentConversation(verified);

  const customerRole = getCustomerRole();

  const assistantRole = getAssistantRole();

  const messages = await prisma.message.findMany({
    where: {
      conversationId:
        verified.conversationId,

      conversation: {
        userId: verified.userId,

        user: {
          isActive: true,
        },
      },

      role: {
        in: [
          customerRole,
          assistantRole,
        ],
      },
    },

    orderBy: [
      {
        createdAt: "desc",
      },
      {
        id: "desc",
      },
    ],

    take: validation.data.limit,

    select: {
      role: true,

      content: true,
    },
  });

  // Retrieve the latest messages first,
  // then restore chronological order.
  const chronologicalMessages =
    messages.reverse();

  const history: AgentMessage[] = [];

  for (const message of chronologicalMessages) {
    const content = redactSensitiveMessage(
      message.content
    );

    if (!content) {
      continue;
    }

    if (message.role === customerRole) {
      history.push({
        role: "user",

        content,
      });

      continue;
    }

    if (message.role === assistantRole) {
      history.push({
        role: "assistant",

        content,
      });
    }
  }

  return history;
}

// =====================================================
// SAVE A COMPLETED CONVERSATION TURN
// =====================================================

// Store the customer message and assistant response
// in a single database transaction.

export async function saveConversationTurn(
  context: ConversationContext,
  input: unknown
) {
  const verified =
    validateConversationContext(context);

  const validation =
    createConversationTurnSchema().safeParse(
      input
    );

  if (!validation.success) {
    throw new AgentMemoryError(
      "INVALID_CONVERSATION_TURN",
      "The conversation messages could not be validated."
    );
  }

  const turn = validation.data;

  const customerMessage = redactSensitiveMessage(
    turn.customerMessage
  );

  const assistantMessage = redactSensitiveMessage(
    turn.assistantMessage
  );

  if (!customerMessage || !assistantMessage) {
    throw new AgentMemoryError(
      "EMPTY_CONVERSATION_MESSAGE",
      "Conversation messages cannot be empty."
    );
  }

  const customerRole = getCustomerRole();

  const assistantRole = getAssistantRole();

  return prisma.$transaction(
    async (tx) => {
      // Acquire a write lock by updating the
      // customer-owned conversation.
      const locked =
        await tx.conversation.updateMany({
          where: {
            id: verified.conversationId,

            userId: verified.userId,

            user: {
              isActive: true,
            },
          },

          data: {
            updatedAt: new Date(),
          },
        });

      if (locked.count !== 1) {
        throw new AgentMemoryError(
          "CONVERSATION_NOT_FOUND",
          "The requested conversation is unavailable.",
          404
        );
      }

      const conversation =
        await tx.conversation.findFirst({
          where: {
            id: verified.conversationId,

            userId: verified.userId,
          },

          select: {
            id: true,

            title: true,
          },
        });

      if (!conversation) {
        throw new AgentMemoryError(
          "CONVERSATION_NOT_FOUND",
          "The requested conversation is unavailable.",
          404
        );
      }

      // Preserve message ordering when several
      // conversation turns arrive close together.
      const latestMessage =
        await tx.message.findFirst({
          where: {
            conversationId:
              verified.conversationId,
          },

          orderBy: [
            {
              createdAt: "desc",
            },
            {
              id: "desc",
            },
          ],

          select: {
            createdAt: true,
          },
        });

      const turnStart = Math.max(
        Date.now(),

        latestMessage
          ? latestMessage.createdAt.getTime() + 1
          : 0
      );

      const customerCreatedAt =
        new Date(turnStart);

      const assistantCreatedAt =
        new Date(turnStart + 1);

      // Save the customer message.
      const savedCustomerMessage =
        await tx.message.create({
          data: {
            conversationId:
              verified.conversationId,

            role: customerRole,

            content: customerMessage,

            createdAt: customerCreatedAt,
          },

          select: {
            id: true,

            createdAt: true,
          },
        });

      // Store only validated operational metadata.
      const safeMetadata = {
        toolsUsed: turn.toolsUsed,

        executions: turn.toolMetadata,
      };

      // Save the assistant response.
      const savedAssistantMessage =
        await tx.message.create({
          data: {
            conversationId:
              verified.conversationId,

            role: assistantRole,

            content: assistantMessage,

            createdAt: assistantCreatedAt,

            toolMetadata: safeMetadata,
          },

          select: {
            id: true,

            createdAt: true,
          },
        });

      // Generate a title only when required.
      const conversationTitle =
        conversation.title ??
        generateConversationTitle(
          customerMessage
        );

      const updatedConversation =
        await tx.conversation.update({
          where: {
            id: conversation.id,
          },

          data: {
            title: conversationTitle,

            updatedAt: assistantCreatedAt,
          },

          select: {
            id: true,

            title: true,

            updatedAt: true,
          },
        });

      return {
        conversationId:
          updatedConversation.id,

        title:
          updatedConversation.title,

        customerMessageId:
          savedCustomerMessage.id,

        assistantMessageId:
          savedAssistantMessage.id,

        updatedAt:
          updatedConversation.updatedAt,
      };
    },
    {
      maxWait: 5000,

      timeout: 10000,
    }
  );
}

// =====================================================
// RETRIEVE CUSTOMER-FACING MESSAGES
// =====================================================

export async function getConversationMessages(
  context: ConversationContext,
  input: unknown = {}
) {
  const verified =
    validateConversationContext(context);

  const validation =
    conversationListSchema.safeParse(
      input
    );

  if (!validation.success) {
    throw new AgentMemoryError(
      "INVALID_MESSAGE_LIST",
      "The message request is invalid."
    );
  }

  const conversation =
    await getAgentConversation(verified);

  const customerRole = getCustomerRole();

  const assistantRole = getAssistantRole();

  const {
    limit,
    cursor,
  } = validation.data;

  // Ensure the supplied message cursor belongs
  // to this authenticated conversation.
  if (cursor) {
    const cursorMessage =
      await prisma.message.findFirst({
        where: {
          id: cursor,

          conversationId:
            verified.conversationId,

          conversation: {
            userId: verified.userId,
          },

          role: {
            in: [
              customerRole,
              assistantRole,
            ],
          },
        },

        select: {
          id: true,
        },
      });

    if (!cursorMessage) {
      throw new AgentMemoryError(
        "INVALID_MESSAGE_CURSOR",
        "The requested message reference is unavailable.",
        400
      );
    }
  }

  const messages = await prisma.message.findMany({
    where: {
      conversationId:
        verified.conversationId,

      conversation: {
        userId: verified.userId,

        user: {
          isActive: true,
        },
      },

      role: {
        in: [
          customerRole,
          assistantRole,
        ],
      },
    },

    orderBy: [
      {
        createdAt: "desc",
      },
      {
        id: "desc",
      },
    ],

    take: limit + 1,

    ...(cursor
      ? {
          cursor: {
            id: cursor,
          },

          skip: 1,
        }
      : {}),

    select: {
      id: true,

      role: true,

      content: true,

      createdAt: true,
    },
  });

  const hasMore = messages.length > limit;

  const visibleMessages = messages.slice(
    0,
    limit
  );

  const oldestMessage =
    visibleMessages.at(-1);

  return {
    conversationId: conversation.id,

    title: conversation.title,

    messages: visibleMessages
      .reverse()
      .map((message) => ({
        id: message.id,

        role:
          message.role === customerRole
            ? "user"
            : "assistant",

        content: redactSensitiveMessage(
          message.content
        ),

        createdAt: message.createdAt,
      })),

    count: visibleMessages.length,

    hasMore,

    nextCursor:
      hasMore && oldestMessage
        ? oldestMessage.id
        : null,
  };
}

// =====================================================
// CREATE OR RESUME A CONVERSATION
// =====================================================

export async function resolveAgentConversation(
  userId: string,
  conversationId?: string
) {
  const authenticatedUserId =
    validateCustomerId(userId);

  if (conversationId !== undefined) {
    const existing = await getAgentConversation({
      userId: authenticatedUserId,

      conversationId,
    });

    return {
      conversationId: existing.id,

      title: existing.title,

      isNew: false,
    };
  }

  const created = await createAgentConversation(
    authenticatedUserId
  );

  return {
    conversationId: created.id,

    title: created.title,

    isNew: true,
  };
}