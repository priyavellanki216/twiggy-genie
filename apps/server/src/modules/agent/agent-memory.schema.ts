import { z } from "zod";

import {
  getAgentConfig,
  ALLOWED_AGENT_TOOLS,
} from "./agent.config.js";

// =====================================================
// CONVERSATION IDENTIFIERS
// =====================================================

export const conversationIdSchema = z
  .string()
  .uuid();

export const conversationUserIdSchema = z
  .string()
  .uuid();

// =====================================================
// CONVERSATION OWNERSHIP CONTEXT
// =====================================================

// Customer identity must originate from the
// authenticated application session.

export const conversationContextSchema = z
  .object({
    userId: conversationUserIdSchema,

    conversationId: conversationIdSchema,
  })
  .strict();

// =====================================================
// CREATE CONVERSATION
// =====================================================

export const createConversationSchema = z
  .object({
    title: z.string()
      .trim()
      .min(1)
      .max(120)
      .optional(),
  })
  .strict();

// =====================================================
// CUSTOMER MESSAGE VALIDATION
// =====================================================

export function createCustomerMessageSchema() {
  const config = getAgentConfig();

  return z.string()
    .trim()
    .min(1, "Message cannot be empty.")
    .max(
      config.maxMessageLength,
      "Message exceeds the allowed length."
    );
}

// =====================================================
// ASSISTANT MESSAGE VALIDATION
// =====================================================

export const assistantMessageSchema = z
  .string()
  .trim()
  .min(1)
  .max(20000);

// =====================================================
// CONVERSATION HISTORY REQUEST
// =====================================================

export function createHistoryRequestSchema() {
  const config = getAgentConfig();

  return z.object({
    conversationId: conversationIdSchema,

    limit: z.number()
      .int()
      .min(1)
      .max(config.maxHistoryMessages)
      .default(config.maxHistoryMessages),
  }).strict();
}

// =====================================================
// CONVERSATION LIST REQUEST
// =====================================================

export const conversationListSchema = z
  .object({
    limit: z.number()
      .int()
      .min(1)
      .max(50)
      .default(20),

    cursor: conversationIdSchema.optional(),
  })
  .strict();

// =====================================================
// SAFE TOOL EXECUTION METADATA
// =====================================================

// Store only explicitly permitted operational fields.
// Never persist raw MCP requests or approval credentials
// in conversation history.

export const safeToolMetadataSchema = z
  .object({
    toolName: z.enum(ALLOWED_AGENT_TOOLS),

    success: z.boolean(),

    durationMs: z.number()
      .int()
      .nonnegative()
      .optional(),

    errorCode: z.string()
      .regex(/^[A-Z0-9_]+$/)
      .max(100)
      .optional(),

    restaurantId: z.string()
      .regex(/^R\d{3}$/)
      .optional(),

    dishId: z.string()
      .regex(/^D\d{4}$/)
      .optional(),

    orderId: z.string()
      .uuid()
      .optional(),

    totalAmount: z.number()
      .int()
      .nonnegative()
      .optional(),

    currency: z.literal("INR").optional(),
  })
  .strict();

// =====================================================
// CONVERSATION TURN VALIDATION
// =====================================================

// A completed turn contains the customer message
// and the corresponding assistant response.

export function createConversationTurnSchema() {
  const config = getAgentConfig();

  return z.object({
    customerMessage:
      createCustomerMessageSchema(),

    assistantMessage:
      assistantMessageSchema,

    toolsUsed: z.array(
      z.enum(ALLOWED_AGENT_TOOLS)
    )
      .max(config.maxToolCalls)
      .default([]),

    toolMetadata: z.array(
      safeToolMetadataSchema
    )
      .max(config.maxToolCalls)
      .default([]),
  }).strict();
}

// =====================================================
// INFERRED TYPES
// =====================================================

export type ConversationContext = z.infer<
  typeof conversationContextSchema
>;

export type CreateConversationInput = z.infer<
  typeof createConversationSchema
>;

export type ConversationHistoryRequest = z.infer<
  ReturnType<typeof createHistoryRequestSchema>
>;

export type ConversationListRequest = z.infer<
  typeof conversationListSchema
>;

export type SafeToolMetadata = z.infer<
  typeof safeToolMetadataSchema
>;

export type ConversationTurn = z.infer<
  ReturnType<typeof createConversationTurnSchema>
>;