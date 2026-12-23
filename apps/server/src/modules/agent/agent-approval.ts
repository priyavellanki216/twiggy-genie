import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

import { z } from "zod";

import {
  getAgentConfig,
} from "./agent.config.js";

import {
  executeReadOnlyAgentTool,
} from "./agent-mcp.client.js";

import {
  mcpPlaceOrderInputSchema,
  mcpPlaceOrderOutputSchema,
  mcpCancelOrderInputSchema,
  mcpCancelOrderOutputSchema,
  mcpTrackOrderOutputSchema,
} from "../../mcp/schemas/order.schema.js";

import type {
  PendingAgentApproval,
  AgentResponse,
} from "./agent.types.js";

import { randomUUID } from "node:crypto";

// =====================================================
// TRUSTED APPROVAL CONTEXT
// =====================================================

// This context must be created by authenticated
// application code.
//
// Never construct this object from AI-generated data
// or directly from a customer request body.

export interface AgentApprovalContext {
  userId: string;

  conversationId: string;

  token: string;

  // Atomically retrieve and consume the approval
  // associated with the current customer decision.
  consumePendingApproval: (
    approvalRequestId: string
  ) => Promise<PendingAgentApproval | null>;

  // Persist the next approval stage privately.
  // Return a new customer-facing approval request ID.
  savePendingApproval: (
    approval: PendingAgentApproval
  ) => Promise<string>;
}

// =====================================================
// APPROVAL RESPONSE
// =====================================================

export interface AgentApprovalResponse
  extends AgentResponse {
  approvalRequestId?: string;
}

// =====================================================
// EXPLICIT CUSTOMER DECISION
// =====================================================

// The application must receive this decision through
// a trusted customer interaction.
//
// The AI model must never generate these decisions.

export const customerApprovalDecisionSchema = z
  .object({
    approvalRequestId: z.string().uuid(),

    decision: z.enum([
      "APPROVE",
      "DECLINE",
    ]),
  })
  .strict();

export type CustomerApprovalDecision = z.infer<
  typeof customerApprovalDecisionSchema
>;

// =====================================================
// CONTROLLED APPROVAL ERRORS
// =====================================================

export class AgentApprovalError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);

    this.name = "AgentApprovalError";
  }
}

// =====================================================
// AUTHENTICATED CONTEXT VALIDATION
// =====================================================

function validateApprovalContext(
  context: AgentApprovalContext
): void {
  if (
    !context.userId ||
    !context.conversationId ||
    typeof context.token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(context.token)
  ) {
    throw new AgentApprovalError(
      "INVALID_APPROVAL_CONTEXT",
      "An authenticated customer session is required."
    );
  }
}

// =====================================================
// APPROVAL OWNERSHIP AND EXPIRY
// =====================================================

function validatePendingApproval(
  context: AgentApprovalContext,
  approval: PendingAgentApproval
): void {
  if (
    approval.userId !== context.userId ||
    approval.conversationId !==
      context.conversationId
  ) {
    throw new AgentApprovalError(
      "APPROVAL_OWNERSHIP_MISMATCH",
      "This approval is unavailable."
    );
  }

  const expiresAt = Date.parse(
    approval.expiresAt
  );

  if (
    !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now()
  ) {
    throw new AgentApprovalError(
      "APPROVAL_EXPIRED",
      "This approval has expired. Please request a new confirmation."
    );
  }
}

// =====================================================
// PRIVATE APPROVAL TOOL CLIENT
// =====================================================

// Only trusted approval functions may invoke this client.

async function invokeApprovalTool(
  token: string,
  toolName: "place_order" | "cancel_order",
  args: Record<string, unknown>
): Promise<unknown> {
  const config = getAgentConfig();

  const client = new Client({
    name: "twiggy-genie-approval",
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

    const available = await client.listTools(
      {},
      {
        timeout: config.toolTimeoutMs,
      }
    );

    const matchingTools = available.tools.filter(
      (tool) => tool.name === toolName
    );

    if (matchingTools.length !== 1) {
      throw new AgentApprovalError(
        "APPROVAL_TOOL_UNAVAILABLE",
        "The requested order service is unavailable."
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
      // Only recognized error codes may be exposed.
      const safeErrors = new Map<string, string>([
        [
          "CONFIRMATION_EXPIRED",
          "The order confirmation expired. Request a fresh preview.",
        ],
        [
          "CONFIRMATION_INVALIDATED",
          "Your cart or preferences changed. Request a fresh preview.",
        ],
        [
          "ORDER_CHANGED",
          "Your order details changed. Request a fresh preview.",
        ],
        [
          "INVALID_CONFIRMATION",
          "The order confirmation is invalid.",
        ],
        [
          "INVALID_APPROVAL_STAGE",
          "The approval sequence is invalid.",
        ],
        [
          "CANCELLATION_NOT_ALLOWED",
          "This order can no longer be cancelled.",
        ],
        [
          "ORDER_ALREADY_CANCELLED",
          "This order has already been cancelled.",
        ],
        [
          "ORDER_NOT_FOUND",
          "The requested order could not be found.",
        ],
        [
          "ORDER_STATUS_CHANGED",
          "The order status changed. Check the latest order status.",
        ],
      ]);

      for (const item of result.content) {
        if (item.type !== "text") {
          continue;
        }

        let parsed: unknown;

        try {
          parsed = JSON.parse(item.text);
        } catch {
          continue;
        }

        if (
          typeof parsed !== "object" ||
          parsed === null ||
          !("code" in parsed) ||
          typeof parsed.code !== "string"
        ) {
          continue;
        }

        const message = safeErrors.get(
          parsed.code
        );

        if (message) {
          throw new AgentApprovalError(
            parsed.code,
            message
          );
        }
      }

      // Unknown mutation outcomes must not be retried
      // automatically.
      throw new Error("UNVERIFIED_TOOL_OUTCOME");
    }

    return result.structuredContent;
  } finally {
    await client.close().catch(() => undefined);
  }
}

// =====================================================
// CONTROLLED ORDER PLACEMENT
// =====================================================

async function executeApprovedOrder(
  context: AgentApprovalContext,
  approval: Extract<
    PendingAgentApproval,
    {
      stage:
        | "AWAITING_ORDER_APPROVAL"
        | "AWAITING_SECOND_APPROVAL";
    }
  >
): Promise<AgentApprovalResponse> {
  const isSecondApproval =
    approval.stage === "AWAITING_SECOND_APPROVAL";

  // Verify the stored approval stage.
  if (
    approval.stage === "AWAITING_ORDER_APPROVAL" &&
    approval.requiresDoubleApproval !==
      (approval.totalAmount > 2000)
  ) {
    throw new AgentApprovalError(
      "INVALID_APPROVAL_STATE",
      "The order requires a fresh checkout preview."
    );
  }

  if (
    isSecondApproval &&
    approval.totalAmount <= 2000
  ) {
    throw new AgentApprovalError(
      "INVALID_APPROVAL_STATE",
      "The order approval state is invalid."
    );
  }

  // Use private approval credentials exclusively.
  const input =
    approval.stage === "AWAITING_SECOND_APPROVAL"
      ? {
          confirmationId:
            approval.confirmationId,

          secondApprovalId:
            approval.secondApprovalId,
        }
      : {
          confirmationId:
            approval.confirmationId,
        };

  const validation =
    mcpPlaceOrderInputSchema.safeParse(
      input
    );

  if (!validation.success) {
    throw new AgentApprovalError(
      "INVALID_APPROVAL_CREDENTIALS",
      "A fresh order preview is required."
    );
  }

  const rawResult = await invokeApprovalTool(
    context.token,
    "place_order",
    validation.data
  );

  const result =
    mcpPlaceOrderOutputSchema.safeParse(
      rawResult
    );

  if (!result.success) {
    throw new Error("UNVERIFIED_PLACEMENT_RESULT");
  }

  const data = result.data;

  // ===================================================
  // HIGH-VALUE FIRST APPROVAL
  // ===================================================

  if (
    data.status ===
      "SECOND_CONFIRMATION_REQUIRED"
  ) {
    if (
      approval.stage !==
        "AWAITING_ORDER_APPROVAL" ||
      !approval.requiresDoubleApproval ||
      approval.totalAmount <= 2000 ||
      data.totalAmount !== approval.totalAmount ||
      !data.secondApprovalId ||
      !data.expiresAt ||
      Date.parse(data.expiresAt) <= Date.now() ||
      Date.parse(data.expiresAt) >
        Date.parse(approval.expiresAt)
    ) {
      throw new Error("INVALID_SECOND_APPROVAL");
    }

    const nextApproval: PendingAgentApproval = {
      stage: "AWAITING_SECOND_APPROVAL",

      userId: context.userId,

      conversationId: context.conversationId,

      confirmationId:
        approval.confirmationId,

      secondApprovalId:
        data.secondApprovalId,

      cartId: approval.cartId,

      cartVersion: approval.cartVersion,

      totalAmount: approval.totalAmount,

      expiresAt: data.expiresAt,
    };

    // Store credentials privately and issue a
    // separate reference for the next decision.
    const approvalRequestId =
      await context.savePendingApproval(
        nextApproval
      );

    if (
      !z.string().uuid().safeParse(
        approvalRequestId
      ).success
    ) {
      throw new Error("INVALID_APPROVAL_REFERENCE");
    }

    return {
      conversationId: context.conversationId,

      status: "SECOND_APPROVAL_REQUIRED",

      message:
        `Your order total is ₹${approval.totalAmount}. ` +
        "This exceeds ₹2,000. Your first approval " +
        "has been recorded. Please confirm again " +
        "to place the order.",

      toolsUsed: ["place_order"],

      approvalRequestId,
    };
  }

  // ===================================================
  // SUCCESSFUL PLACEMENT
  // ===================================================

  if (
    data.status !== "PLACED" ||
    data.orderPlaced !== true ||
    !data.order ||
    data.order.totalAmount !==
      approval.totalAmount
  ) {
    throw new Error("UNVERIFIED_PLACEMENT_RESULT");
  }

  // A high-value order must not be reported as
  // successfully placed on the first approval.
  if (
    approval.totalAmount > 2000 &&
    !isSecondApproval
  ) {
    throw new Error("UNEXPECTED_APPROVAL_SEQUENCE");
  }

  const order = data.order;

  const calculatedTotal = order.items.reduce(
    (sum, item) => sum + item.subtotal,
    0
  );

  const invalidItem = order.items.some(
    (item) =>
      item.subtotal !==
      item.quantity * item.unitPrice
  );

  if (
    invalidItem ||
    calculatedTotal !== order.totalAmount
  ) {
    throw new Error("UNVERIFIED_ORDER_TOTAL");
  }

  const itemSummary = order.items
    .map(
      (item) =>
        `${item.quantity} × ${item.name}`
    )
    .join(", ");

  return {
    conversationId: context.conversationId,

    status: "COMPLETED",

    message:
      `Your order from ${order.restaurantName} ` +
      `has been placed successfully. ` +
      `Items: ${itemSummary}. ` +
      `Total: ₹${order.totalAmount}. ` +
      `Estimated delivery: ${order.etaMinutes} minutes. ` +
      `Order ID: ${order.id}.`,

    toolsUsed: ["place_order"],

    orderId: order.id,
  };
}

// =====================================================
// PREPARE CUSTOMER CANCELLATION
// =====================================================

// Only call this function after the customer
// has requested cancellation of a specific order.

export async function prepareOrderCancellation(
  context: AgentApprovalContext,
  requestedCancellation: unknown
): Promise<AgentApprovalResponse> {
  validateApprovalContext(context);

  const validation =
    mcpCancelOrderInputSchema.safeParse(
      requestedCancellation
    );

  if (!validation.success) {
    return {
      conversationId: context.conversationId,

      status: "CLARIFICATION_REQUIRED",

      message:
        "Please provide the order ID you want to cancel.",

      toolsUsed: [],
    };
  }

  const request = validation.data;

  // Verify ownership and current eligibility.
  const tracking = await executeReadOnlyAgentTool(
    context.token,
    {
      id: randomUUID(),

      name: "track_order",

      arguments: {
        orderId: request.orderId,
      },
    }
  );

  if (!tracking.success) {
    return {
      conversationId: context.conversationId,

      status: "ERROR",

      message: tracking.error.message,

      toolsUsed: ["track_order"],
    };
  }

  const verified =
    mcpTrackOrderOutputSchema.safeParse(
      tracking.data
    );

  if (
    !verified.success ||
    verified.data.id !== request.orderId
  ) {
    return {
      conversationId: context.conversationId,

      status: "ERROR",

      message:
        "The requested order could not be verified.",

      toolsUsed: ["track_order"],
    };
  }

  const order = verified.data;

  if (
    !order.canCancel ||
    order.isCompleted ||
    (
      order.status !== "PLACED" &&
      order.status !== "ACCEPTED"
    )
  ) {
    return {
      conversationId: context.conversationId,

      status: "ERROR",

      message:
        `Your order is currently ${order.status} ` +
        "and can no longer be cancelled.",

      toolsUsed: ["track_order"],

      orderId: order.id,
    };
  }

  // Application-level cancellation confirmation
  // expires after two minutes.
  const expiresAt = new Date(
    Date.now() + 2 * 60 * 1000
  ).toISOString();

  const pendingApproval: PendingAgentApproval = {
    stage: "AWAITING_CANCELLATION_APPROVAL",

    userId: context.userId,

    conversationId: context.conversationId,

    orderId: order.id,

    expiresAt,

    ...(request.reason !== undefined
      ? { reason: request.reason }
      : {}),
  };

  const approvalRequestId =
    await context.savePendingApproval(
      pendingApproval
    );

  if (
    !z.string().uuid().safeParse(
      approvalRequestId
    ).success
  ) {
    throw new AgentApprovalError(
      "INVALID_APPROVAL_REFERENCE",
      "Unable to prepare cancellation confirmation."
    );
  }

  return {
    conversationId: context.conversationId,

    status: "CANCELLATION_APPROVAL_REQUIRED",

    message:
      `Your order from ${order.restaurant.name} ` +
      `has a total of ₹${order.totalAmount}. ` +
      `Order ID: ${order.id}. ` +
      "Do you want to cancel this order?",

    toolsUsed: ["track_order"],

    orderId: order.id,

    approvalRequestId,
  };
}

// =====================================================
// EXECUTE APPROVED CANCELLATION
// =====================================================

async function executeApprovedCancellation(
  context: AgentApprovalContext,
  approval: Extract<
    PendingAgentApproval,
    {
      stage: "AWAITING_CANCELLATION_APPROVAL";
    }
  >
): Promise<AgentApprovalResponse> {
  const validation =
    mcpCancelOrderInputSchema.safeParse({
      orderId: approval.orderId,

      ...(approval.reason !== undefined
        ? { reason: approval.reason }
        : {}),
    });

  if (!validation.success) {
    throw new AgentApprovalError(
      "INVALID_CANCELLATION",
      "The cancellation request is invalid."
    );
  }

  // The commerce service rechecks ownership and
  // cancellation eligibility inside its transaction.
  const rawResult = await invokeApprovalTool(
    context.token,
    "cancel_order",
    validation.data
  );

  const result =
    mcpCancelOrderOutputSchema.safeParse(
      rawResult
    );

  if (
    !result.success ||
    result.data.status !== "CANCELLED" ||
    result.data.orderId !== approval.orderId
  ) {
    throw new Error("UNVERIFIED_CANCELLATION_RESULT");
  }

  return {
    conversationId: context.conversationId,

    status: "COMPLETED",

    message:
      `Your order ${result.data.orderId} ` +
      "has been cancelled successfully.",

    toolsUsed: ["cancel_order"],

    orderId: result.data.orderId,
  };
}

// =====================================================
// CENTRAL CUSTOMER APPROVAL HANDLER
// =====================================================

export async function processCustomerApproval(
  context: AgentApprovalContext,
  customerDecision: unknown
): Promise<AgentApprovalResponse> {
  validateApprovalContext(context);

  const validation =
    customerApprovalDecisionSchema.safeParse(
      customerDecision
    );

  if (!validation.success) {
    return {
      conversationId: context.conversationId,

      status: "ERROR",

      message:
        "A valid approval decision is required.",

      toolsUsed: [],
    };
  }

  const decision = validation.data;

  let pendingApproval:
    | PendingAgentApproval
    | null = null;

  try {
    // The persistence layer must atomically consume
    // this single-use approval reference.
    pendingApproval =
      await context.consumePendingApproval(
        decision.approvalRequestId
      );

    if (!pendingApproval) {
      return {
        conversationId: context.conversationId,

        status: "ERROR",

        message:
          "This approval is unavailable, expired or already used.",

        toolsUsed: [],
      };
    }

    validatePendingApproval(
      context,
      pendingApproval
    );

    // Customer explicitly declines.
    if (decision.decision === "DECLINE") {
      const cancelling =
        pendingApproval.stage ===
        "AWAITING_CANCELLATION_APPROVAL";

      return {
        conversationId: context.conversationId,

        status: "COMPLETED",

        message: cancelling
          ? "The cancellation request was declined. No cancellation was submitted."
          : "The checkout request was declined. No order was submitted.",

        toolsUsed: [],
      };
    }

    // Execute the exact stored approval stage.
    switch (pendingApproval.stage) {
      case "AWAITING_ORDER_APPROVAL":

      case "AWAITING_SECOND_APPROVAL":
        return await executeApprovedOrder(
          context,
          pendingApproval
        );

      case "AWAITING_CANCELLATION_APPROVAL":
        return await executeApprovedCancellation(
          context,
          pendingApproval
        );

      default:
        throw new AgentApprovalError(
          "INVALID_APPROVAL_STAGE",
          "The approval stage is invalid."
        );
    }
  } catch (error: unknown) {
    if (error instanceof AgentApprovalError) {
      return {
        conversationId: context.conversationId,

        status: "ERROR",

        message: error.message,

        toolsUsed: [],
      };
    }

    if (!pendingApproval) {
      return {
        conversationId: context.conversationId,

        status: "ERROR",

        message:
          "Unable to retrieve the pending approval.",

        toolsUsed: [],
      };
    }

    // Never automatically retry an uncertain
    // order placement or cancellation.
    if (
      pendingApproval.stage ===
      "AWAITING_CANCELLATION_APPROVAL"
    ) {
      return {
        conversationId: context.conversationId,

        status: "OUTCOME_UNCERTAIN",

        message:
          "The cancellation outcome could not be verified. " +
          "Please check the current order status before retrying.",

        toolsUsed: ["cancel_order"],

        orderId: pendingApproval.orderId,
      };
    }

    return {
      conversationId: context.conversationId,

      status: "OUTCOME_UNCERTAIN",

      message:
        "The order outcome could not be verified. " +
        "Please check your order history before attempting another purchase.",

      toolsUsed: ["place_order"],
    };
  }
}