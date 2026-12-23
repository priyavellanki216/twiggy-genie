import { z } from "zod";

import {
  ALLOWED_AGENT_TOOLS,
  getAgentConfig,
} from "./agent.config.js";

// Validate customer chat requests.
export function createAgentChatSchema() {
  const config = getAgentConfig();

  return z.object({
    message: z.string()
      .trim()
      .min(1, "Message cannot be empty.")
      .max(
        config.maxMessageLength,
        "Message exceeds the allowed length."
      ),

    conversationId: z.string()
      .uuid()
      .optional(),
  }).strict();
}

// Only registered commerce tools are permitted.
export const agentToolNameSchema = z.enum(
  ALLOWED_AGENT_TOOLS
);

// Validate AI-generated tool requests.
export const agentToolCallSchema = z.object({
  id: z.string()
    .trim()
    .min(1)
    .max(256),

  name: agentToolNameSchema,

  arguments: z.record(
    z.string(),
    z.unknown()
  ),
}).strict();

// Validate the normalized AI model response.
export function createAgentModelResponseSchema() {
  const config = getAgentConfig();

  return z.discriminatedUnion("type", [
    z.object({
      type: z.literal("message"),

      content: z.string()
        .trim()
        .min(1)
        .max(20000),
    }).strict(),

    z.object({
      type: z.literal("tool_calls"),

      toolCalls: z.array(agentToolCallSchema)
        .min(1)
        .max(config.maxToolCalls)
        .refine(
          (calls) =>
            new Set(
              calls.map((call) => call.id)
            ).size === calls.length,
          {
            message: "Duplicate tool call IDs.",
          }
        ),
    }).strict(),
  ]);
}

// Infer the validated chat request type.
export type AgentChatInput = z.infer<
  ReturnType<typeof createAgentChatSchema>
>;