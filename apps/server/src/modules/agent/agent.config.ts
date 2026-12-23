import { z } from "zod";

// Validate agent configuration independently
// from customer-provided input.
const agentEnvironmentSchema = z.object({
  PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(4000),

  AGENT_MAX_TOOL_CALLS: z.coerce
    .number()
    .int()
    .min(1)
    .max(30)
    .default(12),

  AGENT_MAX_ITERATIONS: z.coerce
    .number()
    .int()
    .min(1)
    .max(20)
    .default(8),

  AGENT_TOOL_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(60000)
    .default(15000),

  AGENT_MAX_HISTORY_MESSAGES: z.coerce
    .number()
    .int()
    .min(2)
    .max(100)
    .default(20),

  AGENT_MAX_MESSAGE_LENGTH: z.coerce
    .number()
    .int()
    .min(100)
    .max(10000)
    .default(2000),
});

// Only these MCP tools may be used by the agent.
export const ALLOWED_AGENT_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

export type AgentToolName =
  (typeof ALLOWED_AGENT_TOOLS)[number];

// Tools that require explicit customer authorization.
export const APPROVAL_REQUIRED_TOOLS = [
  "place_order",
  "cancel_order",
] as const satisfies readonly AgentToolName[];

// Check tool names received during MCP discovery.
export function isAllowedAgentTool(
  name: string
): name is AgentToolName {
  return ALLOWED_AGENT_TOOLS.some(
    (tool) => tool === name
  );
}

// Identify actions requiring customer approval.
export function requiresCustomerApproval(
  name: AgentToolName
): boolean {
  return APPROVAL_REQUIRED_TOOLS.some(
    (tool) => tool === name
  );
}

// Read configuration after environment variables
// have been loaded by the application.
export function getAgentConfig() {
  const environment =
    agentEnvironmentSchema.safeParse(process.env);

  if (!environment.success) {
    const invalidFields = environment.error.issues
      .map((issue) => issue.path.join("."))
      .join(", ");

    throw new Error(
      `Invalid agent configuration: ${invalidFields}`
    );
  }

  const env = environment.data;

  return Object.freeze({
    mcpServerUrl:
      `http://127.0.0.1:${env.PORT}/mcp`,

    maxToolCalls:
      env.AGENT_MAX_TOOL_CALLS,

    maxIterations:
      env.AGENT_MAX_ITERATIONS,

    toolTimeoutMs:
      env.AGENT_TOOL_TIMEOUT_MS,

    maxHistoryMessages:
      env.AGENT_MAX_HISTORY_MESSAGES,

    maxMessageLength:
      env.AGENT_MAX_MESSAGE_LENGTH,
  });
}

export type AgentConfig =
  ReturnType<typeof getAgentConfig>;