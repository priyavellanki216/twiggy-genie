import { randomUUID } from "node:crypto";

import { z } from "zod";

import {
  prisma,
} from "../../lib/prisma.js";

import {
  createAgentContext,
} from "./agent-context.js";

import {
  executeReadOnlyAgentTool,
} from "./agent-mcp.client.js";

import {
  prepareOrderCancellation,
} from "./agent-approval.js";

import type {
  AgentApprovalResponse,
} from "./agent-approval.js";

import type {
  AgentToolName,
} from "./agent.config.js";

// =====================================================
// ORDER MANAGEMENT INTENTS
// =====================================================

type OrderIntent = {
  action: "TRACK" | "CANCEL";

  target: "EXPLICIT" | "LATEST" | "UNSPECIFIED";

  orderId?: string;
};

// =====================================================
// EXECUTION TRACE
// =====================================================

export interface AgentOrderTrace {
  toolName: AgentToolName;

  success: boolean;

  latencyMs: number;

  errorCode?: string;
}

export interface AgentOrderOptions {
  token: string;

  conversationId: string;

  message: string;

  signal?: AbortSignal;

  onToolStart?: (
    name: AgentToolName
  ) => void;

  onToolComplete?: (
    trace: AgentOrderTrace
  ) => void;
}

export interface AgentOrderResponse
  extends AgentApprovalResponse {
  trace: AgentOrderTrace[];
}

// =====================================================
// TRACKING RESPONSE VALIDATION
// =====================================================

const trackingSchema = z.object({
  id: z.string().uuid(),

  status: z.enum([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
  ]),

  totalAmount: z.number()
    .int()
    .nonnegative(),

  etaMinutes: z.number()
    .int()
    .nonnegative(),

  canCancel: z.boolean(),

  isCompleted: z.boolean(),

  restaurant: z.object({
    name: z.string().min(1),
  }),

  items: z.array(
    z.object({
      dishName: z.string().min(1),

      quantity: z.number()
        .int()
        .positive(),

      subtotal: z.number()
        .int()
        .nonnegative(),
    })
  ).min(1),

  events: z.array(
    z.object({
      status: z.string(),

      message: z.string(),

      createdAt: z.string(),
    })
  ),
});

type TrackingResult = z.infer<
  typeof trackingSchema
>;

// =====================================================
// INTERPRET CUSTOMER REQUESTS
// =====================================================

export function parseOrderIntent(
  message: string
): OrderIntent | undefined {
  const text = message
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/^please\s+/, "")
    .replace(/\s+please$/, "")
    .replace(/\s+/g, " ");

  // Explicit order ID.
  const explicit = text.match(
    /^(track|cancel) (?:my )?(?:order )?#?([a-f0-9-]{36})$/
  );

  if (explicit?.[1] && explicit[2]) {
    const orderId = z.string()
      .uuid()
      .safeParse(explicit[2]);

    if (!orderId.success) {
      return {
        action:
          explicit[1] === "track"
            ? "TRACK"
            : "CANCEL",

        target: "UNSPECIFIED",
      };
    }

    return {
      action:
        explicit[1] === "track"
          ? "TRACK"
          : "CANCEL",

      target: "EXPLICIT",

      orderId: orderId.data,
    };
  }

  // Latest order tracking.
  if (
    /^(track my latest order|track my last order|where is my latest order|where is my last order|show my latest order|check my latest order|show my last order)$/.test(
      text
    )
  ) {
    return {
      action: "TRACK",

      target: "LATEST",
    };
  }

  // Latest order cancellation.
  if (
    /^(cancel my latest order|cancel my last order)$/.test(
      text
    )
  ) {
    return {
      action: "CANCEL",

      target: "LATEST",
    };
  }

  // Requests without a clear order identifier.
  if (
    /^(track my order|track order|where is my order|what is my order status|what's my order status|show my order status|check my order)$/.test(
      text
    )
  ) {
    return {
      action: "TRACK",

      target: "UNSPECIFIED",
    };
  }

  if (
    /^(cancel my order|cancel order|cancel it)$/.test(
      text
    )
  ) {
    return {
      action: "CANCEL",

      target: "UNSPECIFIED",
    };
  }

  return undefined;
}

// =====================================================
// CUSTOMER-FRIENDLY STATUS LABELS
// =====================================================

const statusLabels: Record<
  TrackingResult["status"],
  string
> = {
  PLACED: "Order placed",

  ACCEPTED: "Restaurant accepted your order",

  PREPARING: "Your food is being prepared",

  OUT_FOR_DELIVERY: "Out for delivery",

  DELIVERED: "Delivered",

  CANCELLED: "Cancelled",
};

// =====================================================
// ORDER TRACKING SUMMARY
// =====================================================

function formatTracking(
  order: TrackingResult
): string {
  const lines: string[] = [
    `Order ID: ${order.id}`,

    `Restaurant: ${order.restaurant.name}`,

    `Status: ${statusLabels[order.status]}`,

    "",
  ];

  order.items.forEach((item, index) => {
    lines.push(
      `${index + 1}. ${item.dishName} ` +
      `× ${item.quantity} — ₹${item.subtotal}`
    );
  });

  lines.push("");

  lines.push(
    `Total amount: ₹${order.totalAmount}`
  );

  if (!order.isCompleted) {
    lines.push(
      `Original delivery estimate: ` +
      `${order.etaMinutes} minutes`
    );
  }

  if (order.status === "DELIVERED") {
    lines.push(
      "Your order has been delivered."
    );
  } else if (order.status === "CANCELLED") {
    lines.push(
      "Your order has been cancelled."
    );
  } else if (order.canCancel) {
    lines.push(
      "This order is currently eligible for cancellation."
    );
  } else {
    lines.push(
      "This order can no longer be cancelled."
    );
  }

  return lines.join("\n");
}

// =====================================================
// AUTHENTICATED ORDER MANAGEMENT
// =====================================================

export async function handleAgentOrders(
  options: AgentOrderOptions
): Promise<AgentOrderResponse | undefined> {
  const intent = parseOrderIntent(
    options.message
  );

  if (!intent) {
    return undefined;
  }

  const trace: AgentOrderTrace[] = [];

  const reply = (
    message: string,
    status: AgentApprovalResponse["status"],
    toolsUsed: AgentToolName[] = []
  ): AgentOrderResponse => ({
    conversationId: options.conversationId,

    message,

    status,

    toolsUsed,

    trace: [...trace],
  });

  if (options.signal?.aborted) {
    throw new Error(
      "AGENT_REQUEST_CANCELLED"
    );
  }

  const context = await createAgentContext(
    options.token,
    options.conversationId
  );

  let orderId = intent.orderId;

  // Resolve an order ID exclusively from the
  // authenticated customer's own order history.
  if (intent.target === "LATEST") {
    const latest = await prisma.order.findFirst({
      where: {
        userId: context.identity.userId,
      },

      orderBy: [
        {
          placedAt: "desc",
        },
        {
          id: "desc",
        },
      ],

      select: {
        id: true,
      },
    });

    if (!latest) {
      return reply(
        "You don't have any orders yet.",
        "COMPLETED"
      );
    }

    orderId = latest.id;
  }

  if (intent.target === "UNSPECIFIED") {
    return reply(
      intent.action === "TRACK"
        ? "Which order would you like to track? " +
          "You can provide its ID or say Track my latest order."
        : "Which order would you like to cancel? " +
          "Please provide its ID or say Cancel my latest order.",

      "CLARIFICATION_REQUIRED"
    );
  }

  if (!orderId) {
    return reply(
      "Please provide a valid order ID.",
      "CLARIFICATION_REQUIRED"
    );
  }

  const verifiedOrderId = orderId;

  // ===================================================
  // TRACK AN ORDER THROUGH MCP
  // ===================================================

  if (intent.action === "TRACK") {
    const toolName = "track_order";

    options.onToolStart?.(toolName);

    const started = performance.now();

    const result =
      await executeReadOnlyAgentTool(
        options.token,
        {
          id: randomUUID(),

          name: toolName,

          arguments: {
            orderId: verifiedOrderId,
          },
        }
      );

    const entry: AgentOrderTrace = {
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
      trackingSchema.safeParse(
        result.data
      );

    if (!validated.success) {
      return reply(
        "I couldn't verify the order tracking information.",
        "ERROR",
        [toolName]
      );
    }

    const order = validated.data;

    if (order.id !== verifiedOrderId) {
      return reply(
        "The requested order could not be verified.",
        "ERROR",
        [toolName]
      );
    }

    const calculatedTotal = order.items.reduce(
      (sum, item) => sum + item.subtotal,
      0
    );

    if (
      calculatedTotal !== order.totalAmount
    ) {
      return reply(
        "The order total could not be verified.",
        "ERROR",
        [toolName]
      );
    }

    if (
      order.isCompleted &&
      order.canCancel
    ) {
      return reply(
        "The order status could not be verified.",
        "ERROR",
        [toolName]
      );
    }

    return {
      conversationId:
        context.identity.conversationId,

      message: formatTracking(order),

      status: "COMPLETED",

      toolsUsed: [toolName],

      orderId: order.id,

      trace: [...trace],
    };
  }

  // ===================================================
  // PREPARE CUSTOMER-CONFIRMED CANCELLATION
  // ===================================================

  if (intent.action === "CANCEL") {
    if (options.signal?.aborted) {
      throw new Error(
        "AGENT_REQUEST_CANCELLED"
      );
    }

    const pending =
      await context.getApprovalReference();

    if (pending) {
      return reply(
        "You already have a pending approval. " +
        "Please complete or decline it before " +
        "requesting another cancellation.",
        "CLARIFICATION_REQUIRED"
      );
    }

    const started = performance.now();

    let cancellation: AgentApprovalResponse;

    try {
      cancellation =
        await prepareOrderCancellation(
          context.approvalContext,
          {
            orderId: verifiedOrderId,
          }
        );
    } catch {
      return reply(
        "I couldn't prepare the cancellation request. " +
        "Please check your order status.",
        "ERROR"
      );
    }

    for (const toolName of cancellation.toolsUsed) {
      const entry: AgentOrderTrace = {
        toolName,

        success:
          cancellation.status !== "ERROR" &&
          cancellation.status !== "OUTCOME_UNCERTAIN",

        latencyMs: Math.round(
          performance.now() - started
        ),
      };

      trace.push(entry);

      options.onToolComplete?.(entry);
    }

    if (
      cancellation.status ===
      "CANCELLATION_APPROVAL_REQUIRED"
    ) {
      const approval =
        await context.getApprovalReference();

      if (
        !approval ||
        !cancellation.approvalRequestId ||
        approval.approvalRequestId !==
          cancellation.approvalRequestId ||
        approval.stage !==
          "AWAITING_CANCELLATION_APPROVAL"
      ) {
        return reply(
          "I couldn't verify the cancellation request. " +
          "Please check your order status.",
          "ERROR",
          [...cancellation.toolsUsed]
        );
      }
    }

    return {
      ...cancellation,

      trace: [...trace],
    };
  }

  return undefined;
}