import type {
  AgentToolName,
} from "./agent.config.js";

import type {
  DiscoveredAgentTool,
} from "./agent-mcp.client.js";

// Supported conversation roles.
export type AgentMessageRole =
  | "system"
  | "user"
  | "assistant"
  | "tool";

// Tool request proposed by the AI model.
export interface AgentToolCall {
  id: string;

  name: AgentToolName;

  arguments: Record<string, unknown>;
}

// Conversation messages exchanged with the model.
export type AgentMessage =
  | {
      role: "system" | "user";
      content: string;
    }
  | {
      role: "assistant";
      content: string;
      toolCalls?: AgentToolCall[];
    }
  | {
      role: "tool";
      content: string;
      toolCallId: string;
      toolName: AgentToolName;
    };

// Controlled result returned after tool execution.
export type AgentToolResult =
  | {
      success: true;
      toolName: AgentToolName;
      data: Record<string, unknown>;
    }
  | {
      success: false;
      toolName: AgentToolName;
      error: {
        code: string;
        message: string;
      };
    };

// Input supplied to an AI model provider.
export interface AgentModelRequest {
  messages: AgentMessage[];

  tools: DiscoveredAgentTool[];

  signal?: AbortSignal;
}

// Possible responses from the AI model.
export type AgentModelResponse =
  | {
      type: "message";
      content: string;
    }
  | {
      type: "tool_calls";
      toolCalls: AgentToolCall[];
    };

// Every AI model provider must implement this interface.
export interface AgentModelProvider {
  readonly name: string;

  generate(
    request: AgentModelRequest
  ): Promise<AgentModelResponse>;
}

// Supported approval stages.
export type AgentApprovalStage =
  | "AWAITING_ORDER_APPROVAL"
  | "AWAITING_SECOND_APPROVAL"
  | "AWAITING_CANCELLATION_APPROVAL";

// Internal approval state.
// Never include this object in model messages
// or customer-facing responses.
export type PendingAgentApproval =
  | {
      stage: "AWAITING_ORDER_APPROVAL";

      userId: string;
      conversationId: string;

      confirmationId: string;

      cartId: string;
      cartVersion: number;

      totalAmount: number;

      requiresDoubleApproval: boolean;

      expiresAt: string;
    }
  | {
      stage: "AWAITING_SECOND_APPROVAL";

      userId: string;
      conversationId: string;

      confirmationId: string;
      secondApprovalId: string;

      cartId: string;
      cartVersion: number;

      totalAmount: number;

      expiresAt: string;
    }
  | {
      stage: "AWAITING_CANCELLATION_APPROVAL";

      userId: string;
      conversationId: string;

      orderId: string;

      reason?: string;

      expiresAt: string;
    };

// Customer-facing agent response.
export interface AgentResponse {
  conversationId: string;

  message: string;

  status:
    | "COMPLETED"
    | "CLARIFICATION_REQUIRED"
    | "APPROVAL_REQUIRED"
    | "SECOND_APPROVAL_REQUIRED"
    | "CANCELLATION_APPROVAL_REQUIRED"
    | "OUTCOME_UNCERTAIN"
    | "ERROR";

  toolsUsed: AgentToolName[];

  orderId?: string;
}