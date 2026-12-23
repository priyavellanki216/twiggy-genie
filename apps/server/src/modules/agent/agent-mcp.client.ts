import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

import {
  getAgentConfig,
  isAllowedAgentTool,
  ALLOWED_AGENT_TOOLS,
} from "./agent.config.js";

import type {
  AgentToolName,
} from "./agent.config.js";

import {
  agentToolCallSchema,
} from "./agent.schema.js";

import type {
  AgentToolResult,
} from "./agent.types.js";

import {
  AgentCommerceError,
  validateAgentCartOperation,
  validateAgentCartResult,
  validateAgentPreviewInput,
  validateAgentPreviewResult,
} from "./agent-commerce.js";

import type {
  AgentCartOperation,
  AgentCommerceContext,
  AgentCheckoutApproval,
} from "./agent-commerce.js";

// =====================================================
// READ-ONLY TOOL PERMISSIONS
// =====================================================

const READ_ONLY_AGENT_TOOLS = [
  "search_restaurants",
  "get_menu",
  "view_cart",
  "track_order",
] as const satisfies readonly AgentToolName[];

export function isReadOnlyAgentTool(
  name: AgentToolName
): boolean {
  return READ_ONLY_AGENT_TOOLS.some(
    (tool) => tool === name
  );
}

// =====================================================
// TRUSTED COMMERCE EXECUTION CONTEXT
// =====================================================

// This context must be constructed by trusted
// application code after authenticating the customer.
//
// Never construct it from AI-generated arguments
// or directly from an HTTP request body.

export interface AgentExecutionContext
  extends AgentCommerceContext {
  token: string;

  // Verify and consume authorization for the exact
  // customer-requested cart operation.
  consumeCartAuthorization: (
    operation: AgentCartOperation
  ) => Promise<boolean>;

  // Remove previously stored checkout approvals.
  clearPendingApproval: () => Promise<void>;

  // Store confirmation credentials privately.
  savePendingApproval: (
    approval: AgentCheckoutApproval
  ) => Promise<void>;
}

// =====================================================
// CONTROLLED MCP CLIENT ERRORS
// =====================================================

export class AgentMcpError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);

    this.name = "AgentMcpError";
  }
}

// =====================================================
// MCP TOKEN VALIDATION
// =====================================================

function validateMcpToken(token: string): void {
  if (
    typeof token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) {
    throw new AgentMcpError(
      "INVALID_MCP_TOKEN",
      "A valid MCP authentication token is required."
    );
  }
}

// =====================================================
// AUTHENTICATED MCP CLIENT
// =====================================================

async function createAgentMcpClient(
  token: string
): Promise<Client> {
  validateMcpToken(token);

  const config = getAgentConfig();

  const client = new Client({
    name: "twiggy-genie-agent",
    version: "1.0.0",
  });

  const transport =
    new StreamableHTTPClientTransport(
      new URL(config.mcpServerUrl),
      {
        requestInit: {
          headers: {
            Authorization: `Bearer ${token}`,
          },

          redirect: "error",
        },
      }
    );

  try {
    await client.connect(
      transport,
      {
        timeout: config.toolTimeoutMs,
      }
    );

    return client;
  } catch {
    await client.close().catch(() => undefined);

    throw new AgentMcpError(
      "MCP_CONNECTION_FAILED",
      "Unable to connect to the Twiggy MCP server."
    );
  }
}

// =====================================================
// MCP CONNECTION LIFECYCLE
// =====================================================

async function withAgentMcpClient<T>(
  token: string,
  operation: (client: Client) => Promise<T>
): Promise<T> {
  const client = await createAgentMcpClient(token);

  try {
    return await operation(client);
  } finally {
    try {
      await client.close();
    } catch {
      console.warn(
        "[Agent MCP] Connection cleanup failed."
      );
    }
  }
}

// =====================================================
// DYNAMIC TOOL DISCOVERY
// =====================================================

async function discoverClientTools(
  client: Client
) {
  const config = getAgentConfig();

  try {
    const result = await client.listTools(
      {},
      {
        timeout: config.toolTimeoutMs,
      }
    );

    const discoveredNames = new Set<string>();

    const tools = result.tools
      .filter((tool) =>
        isAllowedAgentTool(tool.name)
      )
      .map((tool) => {
        if (discoveredNames.has(tool.name)) {
          throw new AgentMcpError(
            "DUPLICATE_MCP_TOOL",
            "Duplicate MCP tool registration detected."
          );
        }

        discoveredNames.add(tool.name);

        if (tool.inputSchema.type !== "object") {
          throw new AgentMcpError(
            "INVALID_MCP_TOOL_SCHEMA",
            "An MCP tool has an invalid input schema."
          );
        }

        if (
          !tool.outputSchema ||
          tool.outputSchema.type !== "object"
        ) {
          throw new AgentMcpError(
            "INVALID_MCP_OUTPUT_SCHEMA",
            "An MCP tool has an invalid output schema."
          );
        }

        return {
          name: tool.name,

          description: tool.description ?? "",

          inputSchema: tool.inputSchema,

          outputSchema: tool.outputSchema,

          annotations: tool.annotations,
        };
      });

    const missingTools =
      ALLOWED_AGENT_TOOLS.filter(
        (name) => !discoveredNames.has(name)
      );

    if (missingTools.length > 0) {
      throw new AgentMcpError(
        "MISSING_MCP_TOOLS",
        `Required tools unavailable: ${missingTools.join(", ")}`
      );
    }

    return tools;
  } catch (error: unknown) {
    if (error instanceof AgentMcpError) {
      throw error;
    }

    throw new AgentMcpError(
      "MCP_DISCOVERY_FAILED",
      "Unable to retrieve available commerce tools."
    );
  }
}

// Public discovery function.
export async function discoverAgentTools(
  token: string
) {
  return withAgentMcpClient(
    token,
    discoverClientTools
  );
}

export type DiscoveredAgentTool =
  Awaited<ReturnType<typeof discoverAgentTools>>[number];

// =====================================================
// MODEL-VISIBLE TOOL DISCOVERY
// =====================================================

// Placement and cancellation are controlled by
// the application approval workflow.
//
// Their raw MCP schemas contain sensitive execution
// parameters that the model must not generate.

export async function discoverModelTools(
  token: string
) {
  const tools = await discoverAgentTools(token);

  return tools
    .filter(
      (tool) =>
        tool.name !== "place_order" &&
        tool.name !== "cancel_order"
    )
    .map((tool) => {
      if (tool.name === "preview_order") {
        return {
          ...tool,

          description:
            "Preview the authenticated customer's cart. " +
            "Show verified items, prices, total, delivery " +
            "summary and budget warnings. Ask for explicit " +
            "customer approval before placement.",

          // The agent receives a filtered preview.
          outputSchema: {
            type: "object" as const,
            properties: {},
          },
        };
      }

      return tool;
    });
}

// =====================================================
// CONTROLLED TOOL FAILURE RESPONSES
// =====================================================

function createToolFailure(
  toolName: AgentToolName,
  code: string,
  message: string
): AgentToolResult {
  return {
    success: false,

    toolName,

    error: {
      code,
      message,
    },
  };
}

// =====================================================
// RESTRICTED ARGUMENT PROTECTION
// =====================================================

const RESTRICTED_ARGUMENT_KEYS = new Set([
  "userid",
  "customerid",
  "sessionid",
  "token",
  "tokenid",
  "accesstoken",
  "authorization",
  "password",
  "confirmationid",
  "secondapprovalid",
  "approved",
  "isadmin",
]);

function containsRestrictedArguments(
  value: unknown,
  depth = 0
): boolean {
  if (depth > 10) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.some((item) =>
      containsRestrictedArguments(
        item,
        depth + 1
      )
    );
  }

  if (
    value === null ||
    typeof value !== "object"
  ) {
    return false;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    const normalizedKey = key
      .replace(/[_\-\s]/g, "")
      .toLowerCase();

    if (
      RESTRICTED_ARGUMENT_KEYS.has(normalizedKey)
    ) {
      return true;
    }

    if (
      containsRestrictedArguments(
        nestedValue,
        depth + 1
      )
    ) {
      return true;
    }
  }

  return false;
}

// =====================================================
// STRUCTURED RESPONSE VALIDATION
// =====================================================

function isStructuredToolOutput(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

// =====================================================
// CONTROLLED MCP ERROR EXTRACTION
// =====================================================

// Only expose recognized application error codes.
// Never forward arbitrary server error messages.

const SAFE_TOOL_ERRORS: Record<string, string> = {
  EMPTY_CART:
    "Add at least one dish before checkout.",

  FOOD_POLICY_VIOLATION:
    "This dish conflicts with your dietary restrictions or allergens.",

  RESTAURANT_CONFLICT:
    "Your cart contains dishes from another restaurant.",

  RESTAURANT_CLOSED:
    "The restaurant is currently closed.",

  RESTAURANT_NOT_FOUND:
    "The requested restaurant is unavailable.",

  DISH_NOT_FOUND:
    "The requested dish is unavailable.",

  CART_ITEM_NOT_FOUND:
    "The selected dish is not present in your cart.",

  INVALID_CART_INPUT:
    "The requested cart change is invalid.",

  INVALID_CART_OPERATION:
    "The selected cart operation is invalid.",

  CART_RESULT_UNCERTAIN:
    "Check your current cart before making another change.",

  ORDER_NOT_FOUND:
    "The requested order could not be found.",

  CONFIRMATION_EXPIRED:
    "The checkout confirmation has expired.",

  CONFIRMATION_INVALIDATED:
    "Order details changed. A fresh preview is required.",

  INVALID_PREVIEW_INPUT:
    "The checkout preview request is invalid.",

  INVALID_PREVIEW_RESULT:
    "The checkout preview could not be verified.",
};

function extractSafeToolError(
  content: unknown
): AgentMcpError | undefined {
  if (!Array.isArray(content)) {
    return undefined;
  }

  for (const item of content) {
    if (
      !isStructuredToolOutput(item) ||
      item.type !== "text" ||
      typeof item.text !== "string"
    ) {
      continue;
    }

    try {
      const parsed: unknown = JSON.parse(item.text);

      if (
        !isStructuredToolOutput(parsed) ||
        typeof parsed.code !== "string"
      ) {
        continue;
      }

      if (
        !Object.prototype.hasOwnProperty.call(
          SAFE_TOOL_ERRORS,
          parsed.code
        )
      ) {
        continue;
      }

      const message = SAFE_TOOL_ERRORS[parsed.code];

      if (message) {
        return new AgentMcpError(
          parsed.code,
          message
        );
      }
    } catch {
      continue;
    }
  }

  return undefined;
}

// =====================================================
// INTERNAL MCP TOOL INVOCATION
// =====================================================

// This function is private to this module.
// Never export unrestricted tool execution.

async function invokeCommerceTool(
  client: Client,
  toolName: AgentToolName,
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const config = getAgentConfig();

  // Placement and cancellation are unavailable
  // through this execution path.
  if (
    toolName === "place_order" ||
    toolName === "cancel_order"
  ) {
    throw new AgentMcpError(
      "APPROVAL_WORKFLOW_REQUIRED",
      "This operation requires explicit customer approval."
    );
  }

  const available = await discoverClientTools(client);

  const registered = available.some(
    (tool) => tool.name === toolName
  );

  if (!registered) {
    throw new AgentMcpError(
      "TOOL_UNAVAILABLE",
      "The requested commerce tool is unavailable."
    );
  }

  const result = await client.callTool(
    {
      name: toolName,
      arguments: args,
    },
    {
      timeout: config.toolTimeoutMs,
    }
  );

  if (result.isError === true) {
    const safeError = extractSafeToolError(
      result.content
    );

    if (safeError) {
      throw safeError;
    }

    if (toolName === "add_to_cart") {
      throw new AgentMcpError(
        "CART_RESULT_UNCERTAIN",
        "Check the current cart before attempting another change."
      );
    }

    throw new AgentMcpError(
      "TOOL_EXECUTION_FAILED",
      "The requested operation could not be completed."
    );
  }

  const data = result.structuredContent;

  if (!isStructuredToolOutput(data)) {
    throw new AgentMcpError(
      toolName === "add_to_cart"
        ? "CART_RESULT_UNCERTAIN"
        : "INVALID_TOOL_RESPONSE",

      toolName === "add_to_cart"
        ? "Check the current cart before attempting another change."
        : "The service returned an invalid response."
    );
  }

  return data;
}

// =====================================================
// READ-ONLY TOOL EXECUTION
// =====================================================

export async function executeReadOnlyAgentTool(
  token: string,
  requestedCall: unknown
): Promise<AgentToolResult> {
  const validation =
    agentToolCallSchema.safeParse(
      requestedCall
    );

  if (!validation.success) {
    throw new AgentMcpError(
      "INVALID_AGENT_TOOL_CALL",
      "The requested tool call is invalid."
    );
  }

  const call = validation.data;

  const toolName = call.name;

  const args = call.arguments;

  if (!isReadOnlyAgentTool(toolName)) {
    return createToolFailure(
      toolName,
      "TOOL_REQUIRES_CONTROLLED_EXECUTION",
      "This operation requires a separate authorized workflow."
    );
  }

  if (containsRestrictedArguments(args)) {
    return createToolFailure(
      toolName,
      "RESTRICTED_TOOL_ARGUMENT",
      "The request contains restricted fields."
    );
  }

  try {
    const data = await withAgentMcpClient(
      token,
      async (client) =>
        invokeCommerceTool(
          client,
          toolName,
          args
        )
    );

    return {
      success: true,
      toolName,
      data,
    };
  } catch (error: unknown) {
    if (error instanceof AgentMcpError) {
      return createToolFailure(
        toolName,
        error.code,
        error.message
      );
    }

    return createToolFailure(
      toolName,
      "MCP_EXECUTION_UNAVAILABLE",
      "The requested service is temporarily unavailable."
    );
  }
}

// =====================================================
// AUTHORIZED CART MODIFICATIONS
// =====================================================

export async function executeAgentCartOperation(
  context: AgentExecutionContext,
  requestedArguments: unknown
): Promise<AgentToolResult> {
  const toolName = "add_to_cart";

  let mutationAttempted = false;

  try {
    if (
      !context.userId ||
      !context.conversationId
    ) {
      throw new AgentMcpError(
        "INVALID_AGENT_CONTEXT",
        "An authenticated conversation is required."
      );
    }

    validateMcpToken(context.token);

    if (
      containsRestrictedArguments(
        requestedArguments
      )
    ) {
      return createToolFailure(
        toolName,
        "RESTRICTED_TOOL_ARGUMENT",
        "The request contains restricted fields."
      );
    }

    // Reuse the existing commerce schemas.
    const operation = validateAgentCartOperation(
      requestedArguments
    );

    // Authorization must be supplied independently
    // by trusted application logic.
    const authorized =
      await context.consumeCartAuthorization(
        operation
      );

    if (authorized !== true) {
      return createToolFailure(
        toolName,
        "CART_AUTHORIZATION_REQUIRED",
        "Please confirm the requested cart change."
      );
    }

    // Any cart change invalidates previous approval.
    await context.clearPendingApproval();

    const data = await withAgentMcpClient(
      context.token,

      async (client) => {
        mutationAttempted = true;

        return invokeCommerceTool(
          client,
          toolName,
          {
            ...operation,
          }
        );
      }
    );

    // Validate totals, quantities and budget flags.
    return validateAgentCartResult(data);
  } catch (error: unknown) {
    if (
      error instanceof AgentCommerceError ||
      error instanceof AgentMcpError
    ) {
      return createToolFailure(
        toolName,
        error.code,
        error.message
      );
    }

    if (mutationAttempted) {
      return createToolFailure(
        toolName,
        "CART_RESULT_UNCERTAIN",
        "The cart may have changed. Check the current cart before retrying."
      );
    }

    return createToolFailure(
      toolName,
      "CART_OPERATION_UNAVAILABLE",
      "The cart operation could not be started."
    );
  }
}

// =====================================================
// PROTECTED CHECKOUT PREVIEW
// =====================================================

export async function executeAgentCheckoutPreview(
  context: AgentExecutionContext,
  requestedArguments: unknown
): Promise<AgentToolResult> {
  const toolName = "preview_order";

  try {
    if (
      !context.userId ||
      !context.conversationId
    ) {
      throw new AgentMcpError(
        "INVALID_AGENT_CONTEXT",
        "An authenticated conversation is required."
      );
    }

    validateMcpToken(context.token);

    // Only an empty object is permitted.
    const args = validateAgentPreviewInput(
      requestedArguments
    );

    // A new preview supersedes previous approvals.
    await context.clearPendingApproval();

    const data = await withAgentMcpClient(
      context.token,

      async (client) =>
        invokeCommerceTool(
          client,
          toolName,
          args
        )
    );

    // Separate sensitive confirmation credentials
    // from customer-facing checkout information.
    const preview = validateAgentPreviewResult(
      data,
      {
        userId: context.userId,

        conversationId: context.conversationId,
      }
    );

    // Persist approval credentials using trusted
    // application code before returning the preview.
    await context.savePendingApproval(
      preview.pendingApproval
    );

    // Never return the pendingApproval object
    // to the AI model.
    return preview.toolResult;
  } catch (error: unknown) {
    if (
      error instanceof AgentCommerceError ||
      error instanceof AgentMcpError
    ) {
      return createToolFailure(
        toolName,
        error.code,
        error.message
      );
    }

    return createToolFailure(
      toolName,
      "PREVIEW_UNAVAILABLE",
      "Unable to prepare a verified checkout preview. Please request a new preview."
    );
  }
}

// =====================================================
// CENTRAL AGENT TOOL DISPATCHER
// =====================================================

// All model-generated tool requests must pass
// through this controlled dispatcher.

export async function executeAgentTool(
  context: AgentExecutionContext,
  requestedCall: unknown
): Promise<AgentToolResult> {
  const validation =
    agentToolCallSchema.safeParse(
      requestedCall
    );

  if (!validation.success) {
    throw new AgentMcpError(
      "INVALID_AGENT_TOOL_CALL",
      "The requested tool call is invalid."
    );
  }

  const call = validation.data;

  // Information retrieval.
  if (isReadOnlyAgentTool(call.name)) {
    return executeReadOnlyAgentTool(
      context.token,
      call
    );
  }

  // Authorized cart operations.
  if (call.name === "add_to_cart") {
    return executeAgentCartOperation(
      context,
      call.arguments
    );
  }

  // Checkout preview.
  if (call.name === "preview_order") {
    return executeAgentCheckoutPreview(
      context,
      call.arguments
    );
  }

  // Direct model execution of order placement
  // and cancellation is prohibited.
  if (
    call.name === "place_order" ||
    call.name === "cancel_order"
  ) {
    return createToolFailure(
      call.name,
      "APPROVAL_WORKFLOW_REQUIRED",
      "This operation requires explicit customer approval."
    );
  }

  return createToolFailure(
    call.name,
    "UNSUPPORTED_AGENT_TOOL",
    "The requested operation is unavailable."
  );
}