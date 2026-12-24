export type ToolName =
  | "search_restaurants"
  | "get_menu"
  | "add_to_cart"
  | "view_cart"
  | "preview_order"
  | "place_order"
  | "track_order"
  | "cancel_order";

export type AgentStatus =
  | "COMPLETED"
  | "CLARIFICATION_REQUIRED"
  | "APPROVAL_REQUIRED"
  | "SECOND_APPROVAL_REQUIRED"
  | "CANCELLATION_APPROVAL_REQUIRED"
  | "OUTCOME_UNCERTAIN"
  | "ERROR";

export interface ChatRequest {
  message: string;

  conversationId?: string;

  approvalRequestId?: string;
}

export interface ToolTrace {
  toolName: ToolName;

  success: boolean;

  latencyMs: number;

  errorCode?: string;
}

export interface AgentMetrics {
  iterations: number;

  toolCalls: number;

  latencyMs: number;

  totalTokens: number | null;

  totalCostUsd: number | null;

  toolTrace: ToolTrace[];
}

export interface ChatResult {
  conversationId: string;

  message: string;

  status: AgentStatus;

  toolsUsed: ToolName[];

  approvalRequestId?: string;

  orderId?: string;

  metrics: AgentMetrics;
}

export interface ChatMessage {
  id: string;

  role: "user" | "assistant";

  content: string;

  createdAt: string;

  status?: AgentStatus;

  tools?: ToolTrace[];

  approvalRequestId?: string;

  orderId?: string;
}

export interface ToolExecution {
  toolName: ToolName;

  state: "RUNNING" | "COMPLETED" | "FAILED";

  latencyMs?: number;
}

export interface StreamCallbacks {
  onConversation?: (
    conversationId: string
  ) => void;

  onStatus?: (
    message: string
  ) => void;

  onToolStart?: (
    toolName: ToolName
  ) => void;

  onToolComplete?: (
    trace: ToolTrace
  ) => void;

  onResult?: (
    result: ChatResult
  ) => void;
}