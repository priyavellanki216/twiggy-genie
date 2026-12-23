import { z } from "zod";

import {
  mcpCartInputSchema,
  mcpCartOutputSchema,
  cartOperationSchema,
} from "../../mcp/schemas/cart.schema.js";

import {
  mcpPreviewOrderInputSchema,
  mcpPreviewOrderOutputSchema,
} from "../../mcp/schemas/order.schema.js";

import type {
  AgentToolResult,
  PendingAgentApproval,
} from "./agent.types.js";

// =====================================================
// COMMERCE TYPES
// =====================================================

export type AgentCartOperation = z.infer<
  typeof cartOperationSchema
>;

export type AgentOrderPreview = z.infer<
  typeof mcpPreviewOrderOutputSchema
>;

export type AgentCheckoutApproval = Extract<
  PendingAgentApproval,
  {
    stage: "AWAITING_ORDER_APPROVAL";
  }
>;

// Trusted context supplied by application code.
export interface AgentCommerceContext {
  userId: string;
  conversationId: string;
}

// The internal approval must never be forwarded
// to the AI model or customer.
export interface AgentPreviewResult {
  toolResult: AgentToolResult;
  pendingApproval: AgentCheckoutApproval;
}

// =====================================================
// CONTROLLED COMMERCE ERRORS
// =====================================================

export class AgentCommerceError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);

    this.name = "AgentCommerceError";
  }
}

// =====================================================
// CART OPERATION VALIDATION
// =====================================================

export function validateAgentCartOperation(
  input: unknown
): AgentCartOperation {
  // Apply the existing MCP input rules.
  // This also supplies the default ADD action.
  const initial = mcpCartInputSchema.safeParse(
    input
  );

  if (!initial.success) {
    throw new AgentCommerceError(
      "INVALID_CART_INPUT",
      "The requested cart change is invalid."
    );
  }

  // Validate the precise fields permitted
  // for the selected operation.
  const operation = cartOperationSchema.safeParse(
    initial.data
  );

  if (!operation.success) {
    throw new AgentCommerceError(
      "INVALID_CART_OPERATION",
      "The selected cart operation requires different arguments."
    );
  }

  const data = operation.data;

  // Prevent meaningless replacements.
  if (
    data.action === "REPLACE" &&
    data.dishId === data.newDishId
  ) {
    throw new AgentCommerceError(
      "IDENTICAL_REPLACEMENT",
      "Choose a different replacement dish."
    );
  }

  return data;
}

// =====================================================
// CART RESULT VALIDATION
// =====================================================

export function validateAgentCartResult(
  input: unknown
): AgentToolResult {
  const validation = mcpCartOutputSchema.safeParse(
    input
  );

  if (!validation.success) {
    throw new AgentCommerceError(
      "CART_RESULT_UNCERTAIN",
      "Check the current cart before attempting another change."
    );
  }

  const cart = validation.data;

  const calculatedTotal = cart.items.reduce(
    (sum, item) => sum + item.subtotal,
    0
  );

  const calculatedQuantity = cart.items.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const uniqueDishIds = new Set(
    cart.items.map((item) => item.dishId)
  );

  const invalidItem = cart.items.some(
    (item) =>
      item.subtotal !==
        item.unitPrice * item.quantity ||
      item.restaurantId !== cart.restaurantId
  );

  const expectedBudgetExcess = Math.max(
    0,
    cart.totalAmount - cart.defaultBudget
  );

  const expectedEligibility =
    cart.items.length > 0 &&
    cart.items.every(
      (item) =>
        item.eligible &&
        item.violations.length === 0
    );

  if (
    invalidItem ||
    uniqueDishIds.size !== cart.items.length ||
    cart.distinctItems !== cart.items.length ||
    cart.totalQuantity !== calculatedQuantity ||
    cart.totalAmount !== calculatedTotal ||
    cart.overBudget !==
      (cart.totalAmount > cart.defaultBudget) ||
    cart.budgetExcess !== expectedBudgetExcess ||
    cart.requiresDoubleApproval !==
      (cart.totalAmount > 2000) ||
    cart.allItemsEligible !== expectedEligibility
  ) {
    throw new AgentCommerceError(
      "CART_RESULT_UNCERTAIN",
      "The updated cart could not be verified. Retrieve the cart again."
    );
  }

  // Empty carts must have no restaurant association.
  if (
    cart.items.length === 0 &&
    (
      cart.restaurantId !== null ||
      cart.restaurantName !== null
    )
  ) {
    throw new AgentCommerceError(
      "CART_RESULT_UNCERTAIN",
      "The empty cart state could not be verified."
    );
  }

  return {
    success: true,

    toolName: "add_to_cart",

    data: {
      restaurantId: cart.restaurantId,

      restaurantName: cart.restaurantName,

      items: cart.items,

      distinctItems: cart.distinctItems,

      totalQuantity: cart.totalQuantity,

      currency: cart.currency,

      totalAmount: cart.totalAmount,

      defaultBudget: cart.defaultBudget,

      overBudget: cart.overBudget,

      budgetExcess: cart.budgetExcess,

      requiresDoubleApproval:
        cart.requiresDoubleApproval,

      allItemsEligible: cart.allItemsEligible,
    },
  };
}

// =====================================================
// CHECKOUT PREVIEW INPUT VALIDATION
// =====================================================

export function validateAgentPreviewInput(
  input: unknown
) {
  const validation =
    mcpPreviewOrderInputSchema.safeParse(
      input
    );

  if (!validation.success) {
    throw new AgentCommerceError(
      "INVALID_PREVIEW_INPUT",
      "Checkout preview cannot accept custom order information."
    );
  }

  return validation.data;
}

// =====================================================
// CHECKOUT PREVIEW RESULT VALIDATION
// =====================================================

export function validateAgentPreviewResult(
  input: unknown,
  context: AgentCommerceContext
): AgentPreviewResult {
  if (
    !context.userId ||
    !context.conversationId
  ) {
    throw new AgentCommerceError(
      "INVALID_AGENT_CONTEXT",
      "An authenticated conversation is required."
    );
  }

  const validation =
    mcpPreviewOrderOutputSchema.safeParse(
      input
    );

  if (!validation.success) {
    throw new AgentCommerceError(
      "INVALID_PREVIEW_RESULT",
      "The checkout preview could not be verified."
    );
  }

  const preview = validation.data;

  // Verify confirmation expiry.
  const expiryTime = Date.parse(
    preview.expiresAt
  );

  if (
    !Number.isFinite(expiryTime) ||
    expiryTime <= Date.now()
  ) {
    throw new AgentCommerceError(
      "CONFIRMATION_EXPIRED",
      "The checkout preview has expired."
    );
  }

  // Verify item arithmetic.
  const calculatedTotal = preview.items.reduce(
    (sum, item) => sum + item.subtotal,
    0
  );

  const calculatedQuantity = preview.items.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const invalidItem = preview.items.some(
    (item) =>
      item.subtotal !==
      item.quantity * item.unitPrice
  );

  const expectedBudgetExcess = Math.max(
    0,
    preview.totalAmount - preview.defaultBudget
  );

  const uniqueDishIds = new Set(
    preview.items.map((item) => item.dishId)
  );

  if (
    invalidItem ||
    uniqueDishIds.size !== preview.items.length ||
    calculatedTotal !== preview.totalAmount ||
    calculatedQuantity !== preview.totalQuantity ||
    preview.requiresDoubleApproval !==
      (preview.totalAmount > 2000) ||
    preview.overBudget !==
      (preview.totalAmount > preview.defaultBudget) ||
    preview.budgetExcess !== expectedBudgetExcess
  ) {
    throw new AgentCommerceError(
      "PREVIEW_INCONSISTENT",
      "The checkout totals could not be verified."
    );
  }

  // ===================================================
  // PRIVATE APPROVAL STATE
  // ===================================================

  // This object belongs exclusively to the
  // trusted application approval workflow.
  const pendingApproval: AgentCheckoutApproval = {
    stage: "AWAITING_ORDER_APPROVAL",

    userId: context.userId,

    conversationId: context.conversationId,

    confirmationId: preview.confirmationId,

    cartId: preview.cartId,

    cartVersion: preview.cartVersion,

    totalAmount: preview.totalAmount,

    requiresDoubleApproval:
      preview.requiresDoubleApproval,

    expiresAt: preview.expiresAt,
  };

  // ===================================================
  // MODEL-SAFE PREVIEW
  // ===================================================

  // Explicitly select fields that may be supplied
  // to the AI model.
  const toolResult: AgentToolResult = {
    success: true,

    toolName: "preview_order",

    data: {
      restaurantId: preview.restaurantId,

      restaurantName: preview.restaurantName,

      items: preview.items,

      totalQuantity: preview.totalQuantity,

      currency: preview.currency,

      totalAmount: preview.totalAmount,

      defaultBudget: preview.defaultBudget,

      overBudget: preview.overBudget,

      budgetExcess: preview.budgetExcess,

      requiresDoubleApproval:
        preview.requiresDoubleApproval,

      etaMinutes: preview.etaMinutes,

      deliveryAddress: {
        label: preview.deliveryAddress.label,
        city: preview.deliveryAddress.city,
      },

      confirmationRequired: true,

      approvalMessage: preview.approvalMessage,
    },
  };

  return {
    toolResult,
    pendingApproval,
  };
}