import { z } from "zod";

import {
  createAgentContext,
} from "./agent-context.js";

import {
  executeAgentCheckoutPreview,
} from "./agent-mcp.client.js";

import {
  processCustomerApproval,
} from "./agent-approval.js";

import type {
  AgentApprovalResponse,
} from "./agent-approval.js";

import type {
  AgentToolName,
} from "./agent.config.js";

// =====================================================
// CUSTOMER CHECKOUT INTENTS
// =====================================================

type CheckoutIntent =
  | "PREVIEW"
  | "APPROVE"
  | "DECLINE";

// =====================================================
// CUSTOMER-FACING PREVIEW VALIDATION
// =====================================================

const checkoutPreviewSchema = z.object({
  restaurantName: z.string().min(1),

  items: z.array(
    z.object({
      name: z.string().min(1),

      quantity: z.number().int().positive(),

      unitPrice: z.number().int().nonnegative(),

      subtotal: z.number().int().nonnegative(),
    })
  ).min(1),

  totalAmount: z.number().int().nonnegative(),

  defaultBudget: z.number().int().nonnegative(),

  overBudget: z.boolean(),

  budgetExcess: z.number().int().nonnegative(),

  requiresDoubleApproval: z.boolean(),

  etaMinutes: z.number().int().nonnegative(),

  deliveryAddress: z.object({
    label: z.string().min(1),

    city: z.string().min(1),
  }),
});

type CheckoutPreview = z.infer<
  typeof checkoutPreviewSchema
>;

// =====================================================
// CHECKOUT EXECUTION OPTIONS
// =====================================================

export interface AgentCheckoutOptions {
  token: string;

  conversationId: string;

  message: string;

  approvalRequestId?: string;

  signal?: AbortSignal;

  onToolStart?: (
    name: AgentToolName
  ) => void;

  onToolComplete?: (
    trace: CheckoutTrace
  ) => void;
}

export interface CheckoutTrace {
  toolName: AgentToolName;

  success: boolean;

  latencyMs: number;

  errorCode?: string;
}

export interface AgentCheckoutResponse
  extends AgentApprovalResponse {
  trace: CheckoutTrace[];
}

// =====================================================
// EXPLICIT CUSTOMER INTENT DETECTION
// =====================================================

export function parseCheckoutIntent(
  message: string
): CheckoutIntent | undefined {
  const text = message
    .toLowerCase()
    .trim()
    .replace(/[.!]+$/, "")
    .replace(/^please\s+/, "")
    .replace(/\s+please$/, "")
    .replace(/\s+/g, " ");

  if (
    /^(checkout|check out|proceed to checkout|preview order|preview my order|show my order preview|show order preview|review my order|place my order|place order|order now|proceed with my order)$/.test(
      text
    )
  ) {
    return "PREVIEW";
  }

  // Only explicit affirmative responses are accepted.
  if (
    /^(yes|yes confirm|yes, confirm|confirm|i confirm|yes place it|yes, place it|yes place the order|yes, place the order|yes i confirm|yes, i confirm|confirm order|approve|yes proceed|yes, proceed)$/.test(
      text
    )
  ) {
    return "APPROVE";
  }

  if (
    /^(no|no thanks|no, thanks|decline|do not proceed|don't proceed|do not place the order|don't place the order|stop checkout|cancel checkout|nevermind|never mind)$/.test(
      text
    )
  ) {
    return "DECLINE";
  }

  return undefined;
}

// =====================================================
// SERVER-GENERATED CHECKOUT SUMMARY
// =====================================================

function formatCheckoutPreview(
  preview: CheckoutPreview
): string {
  const lines: string[] = [
    "Please review your order.",
    "",
    `Restaurant: ${preview.restaurantName}`,
    "",
  ];

  preview.items.forEach((item, index) => {
    lines.push(
      `${index + 1}. ${item.name} × ${item.quantity}`
    );

    lines.push(
      `₹${item.unitPrice} each | ₹${item.subtotal}`
    );
  });

  lines.push("");

  lines.push(
    `Total amount: ₹${preview.totalAmount}`
  );

  lines.push(
    `Estimated delivery: ${preview.etaMinutes} minutes`
  );

  lines.push(
    `Delivery: ${preview.deliveryAddress.label}, ` +
    `${preview.deliveryAddress.city}`
  );

  lines.push(
    `Default budget: ₹${preview.defaultBudget}`
  );

  if (preview.overBudget) {
    lines.push("");

    lines.push(
      `This order exceeds your budget by ` +
      `₹${preview.budgetExcess}.`
    );
  }

  if (preview.requiresDoubleApproval) {
    lines.push("");

    lines.push(
      "This order exceeds ₹2,000 and requires " +
      "two separate customer approvals."
    );
  }

  lines.push("");

  lines.push(
    preview.requiresDoubleApproval
      ? "Would you like to continue with this high-value order?"
      : "Would you like to place this order?"
  );

  lines.push(
    "Reply Yes to confirm or No to decline."
  );

  return lines.join("\n");
}

// =====================================================
// PREVIEW ARITHMETIC VERIFICATION
// =====================================================

function verifyPreview(
  preview: CheckoutPreview
): boolean {
  const calculatedTotal = preview.items.reduce(
    (sum, item) => sum + item.subtotal,
    0
  );

  const invalidItem = preview.items.some(
    (item) =>
      item.quantity * item.unitPrice !==
      item.subtotal
  );

  if (invalidItem) {
    return false;
  }

  if (
    calculatedTotal !== preview.totalAmount
  ) {
    return false;
  }

  if (
    preview.overBudget !==
    (preview.totalAmount > preview.defaultBudget)
  ) {
    return false;
  }

  if (
    preview.budgetExcess !==
    Math.max(
      0,
      preview.totalAmount - preview.defaultBudget
    )
  ) {
    return false;
  }

  if (
    preview.requiresDoubleApproval !==
    (preview.totalAmount > 2000)
  ) {
    return false;
  }

  return true;
}

// =====================================================
// CONTROLLED CHECKOUT EXECUTION
// =====================================================

export async function handleAgentCheckout(
  options: AgentCheckoutOptions
): Promise<AgentCheckoutResponse | undefined> {
  const intent = parseCheckoutIntent(
    options.message
  );

  const trace: CheckoutTrace[] = [];

  const reply = (
    message: string,
    status: AgentApprovalResponse["status"],
    toolsUsed: AgentToolName[] = []
  ): AgentCheckoutResponse => ({
    conversationId: options.conversationId,

    message,

    status,

    toolsUsed,

    trace: [...trace],
  });

  if (!intent) {
    // Never forward an approval reference with
    // an ambiguous customer decision.
    if (options.approvalRequestId !== undefined) {
      return reply(
        "Please reply Yes or No to the displayed request.",
        "CLARIFICATION_REQUIRED"
      );
    }

    return undefined;
  }

  if (options.signal?.aborted) {
    throw new Error(
      "AGENT_REQUEST_CANCELLED"
    );
  }

  // Bind the operation to the authenticated customer.
  const context = await createAgentContext(
    options.token,
    options.conversationId
  );

  // ===================================================
  // CHECKOUT PREVIEW
  // ===================================================

  if (intent === "PREVIEW") {
    const toolName = "preview_order";

    options.onToolStart?.(toolName);

    const started = performance.now();

    let savedReference: string | undefined;

    // Capture the public reference belonging to
    // this exact preview operation.
    const previewContext = {
      ...context.executionContext,

      savePendingApproval: async (
        approval: Parameters<
          typeof context.executionContext.savePendingApproval
        >[0]
      ): Promise<void> => {
        savedReference =
          await context.approvalContext.savePendingApproval(
            approval
          );
      },
    };

    const result = await executeAgentCheckoutPreview(
      previewContext,
      {}
    );

    const entry: CheckoutTrace = {
      toolName,

      success: result.success,

      latencyMs: Math.round(
        performance.now() - started
      ),

      ...(!result.success
        ? {
            errorCode: result.error.code,
          }
        : {}),
    };

    trace.push(entry);

    options.onToolComplete?.(entry);

    if (!result.success) {
      return reply(
        result.error.message,
        "ERROR",
        [toolName]
      );
    }

    const validated =
      checkoutPreviewSchema.safeParse(
        result.data
      );

    if (!validated.success) {
      return reply(
        "I couldn't verify the order preview. " +
        "Please request a fresh checkout preview.",
        "ERROR",
        [toolName]
      );
    }

    if (!verifyPreview(validated.data)) {
      return reply(
        "I couldn't verify the order totals. " +
        "Please request a new preview.",
        "ERROR",
        [toolName]
      );
    }

    if (!savedReference) {
      return reply(
        "The approval request could not be saved. " +
        "Please preview your order again.",
        "ERROR",
        [toolName]
      );
    }

    const pending =
      await context.getApprovalReference();

    if (
      !pending ||
      pending.approvalRequestId !== savedReference ||
      pending.stage !== "AWAITING_ORDER_APPROVAL"
    ) {
      return reply(
        "This preview is no longer current. " +
        "Please request a new one.",
        "ERROR",
        [toolName]
      );
    }

    return {
      conversationId:
        context.identity.conversationId,

      message: formatCheckoutPreview(
        validated.data
      ),

      status: "APPROVAL_REQUIRED",

      toolsUsed: [toolName],

      approvalRequestId: savedReference,

      trace: [...trace],
    };
  }

  // ===================================================
  // EXPLICIT APPROVAL OR REJECTION
  // ===================================================

  const referenceValidation = z.string()
    .uuid()
    .safeParse(options.approvalRequestId);

  if (!referenceValidation.success) {
    return reply(
      "There is no matching approval request. " +
      "Please review your order before confirming.",
      "CLARIFICATION_REQUIRED"
    );
  }

  const approvalRequestId =
    referenceValidation.data;

  const pending =
    await context.getApprovalReference();

  if (
    !pending ||
    pending.approvalRequestId !== approvalRequestId
  ) {
    return reply(
      "This approval request has expired, changed " +
      "or already been used. Please preview again.",
      "ERROR"
    );
  }

  if (options.signal?.aborted) {
    throw new Error(
      "AGENT_REQUEST_CANCELLED"
    );
  }

  const decision =
    intent === "APPROVE"
      ? "APPROVE"
      : "DECLINE";

  // The existing approval handler atomically consumes
  // the matching request and verifies expiry.
  const started = performance.now();

  let approvalResult: AgentApprovalResponse;

  try {
    approvalResult =
      await processCustomerApproval(
        context.approvalContext,
        {
          approvalRequestId,

          decision,
        }
      );
  } catch {
    return reply(
      decision === "APPROVE"
        ? "I couldn't verify the operation outcome. " +
          "Please check your order history before retrying."
        : "I couldn't verify the rejection. " +
          "Please request a fresh preview.",
      decision === "APPROVE"
        ? "OUTCOME_UNCERTAIN"
        : "ERROR"
    );
  }

  // Record tools actually reported by the trusted
  // approval handler.
  for (const toolName of approvalResult.toolsUsed) {
    const entry: CheckoutTrace = {
      toolName,

      success:
        approvalResult.status !== "ERROR" &&
        approvalResult.status !== "OUTCOME_UNCERTAIN",

      latencyMs: Math.round(
        performance.now() - started
      ),
    };

    trace.push(entry);

    options.onToolComplete?.(entry);
  }

  // A high-value order must receive a new,
  // independently approved request.
  if (
    approvalResult.status ===
    "SECOND_APPROVAL_REQUIRED"
  ) {
    const secondReference =
      approvalResult.approvalRequestId;

    if (
      !secondReference ||
      secondReference === approvalRequestId
    ) {
      return reply(
        "The second approval could not be verified. " +
        "Please request a fresh checkout preview.",
        "ERROR",
        [...approvalResult.toolsUsed]
      );
    }

    const secondPending =
      await context.getApprovalReference();

    if (
      !secondPending ||
      secondPending.approvalRequestId !==
        secondReference ||
      secondPending.stage !==
        "AWAITING_SECOND_APPROVAL"
    ) {
      return reply(
        "The second approval is no longer available. " +
        "Please preview your order again.",
        "ERROR",
        [...approvalResult.toolsUsed]
      );
    }
  }

  return {
    ...approvalResult,

    trace: [...trace],
  };
}