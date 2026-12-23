import "dotenv/config";

import {
  test,
  after,
} from "node:test";

import assert from "node:assert/strict";

import {
  randomUUID,
} from "node:crypto";

import {
  prisma,
} from "../dist/lib/prisma.js";

import {
  hashToken,
} from "../dist/lib/security.js";

const BASE_URL = "http://127.0.0.1:4000/api";

const SEARCH_MESSAGE =
  "Find spicy vegetarian food under 300 rupees " +
  "that arrives within 30 minutes. " +
  "I am allergic to peanuts. Show me the best options.";

after(async () => {
  await prisma.$disconnect();
});

// =====================================================
// CREATE AN ISOLATED EVALUATION CUSTOMER
// =====================================================

async function createCustomer() {
  const response = await fetch(
    `${BASE_URL}/eval/token`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      }),
    }
  );

  assert.equal(response.ok, true);

  const { token } = await response.json();

  assert.ok(token);

  const session = await prisma.accessToken.findUnique({
    where: {
      tokenHash: hashToken(token),
    },

    select: {
      userId: true,
    },
  });

  assert.ok(session);

  return {
    token,

    userId: session.userId,

    conversationId: undefined,
  };
}

// =====================================================
// AUTHENTICATED CHAT REQUEST
// =====================================================

async function chat(
  customer,
  message,
  approvalRequestId
) {
  const response = await fetch(
    `${BASE_URL}/agent/chat`,
    {
      method: "POST",

      headers: {
        Authorization: `Bearer ${customer.token}`,

        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        message,

        ...(customer.conversationId
          ? {
              conversationId:
                customer.conversationId,
            }
          : {}),

        ...(approvalRequestId
          ? {
              approvalRequestId,
            }
          : {}),
      }),

      signal: AbortSignal.timeout(60000),
    }
  );

  const result = await response.json();

  assert.equal(
    response.ok,
    true,
    result.error?.message ?? "Chat request failed"
  );

  assert.equal(result.success, true);

  assert.ok(result.data.conversationId);

  if (customer.conversationId) {
    assert.equal(
      result.data.conversationId,
      customer.conversationId
    );
  }

  customer.conversationId =
    result.data.conversationId;

  return result.data;
}

// =====================================================
// CREATE A CART
// =====================================================

async function prepareCart(customer) {
  const discovery = await chat(
    customer,
    SEARCH_MESSAGE
  );

  assert.equal(discovery.status, "COMPLETED");

  assert.ok(
    discovery.message.includes(
      "Mysore Masala Dosa"
    )
  );

  const addition = await chat(
    customer,
    "Add option 1"
  );

  assert.equal(addition.status, "COMPLETED");

  assert.ok(addition.message.includes("272"));
}

// =====================================================
// ORDER DATABASE VERIFICATION
// =====================================================

async function countOrders(customer) {
  return prisma.order.count({
    where: {
      userId: customer.userId,
    },
  });
}

async function getOrder(orderId) {
  return prisma.order.findUniqueOrThrow({
    where: {
      id: orderId,
    },

    select: {
      id: true,
      status: true,
      totalAmount: true,
      cancelledAt: true,
    },
  });
}

// =====================================================
// AUTHENTICATION TESTS
// =====================================================

test(
  "Anonymous chat requests are rejected",
  async () => {
    const response = await fetch(
      `${BASE_URL}/agent/chat`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          message: "Show my cart",
        }),
      }
    );

    assert.equal(response.status, 401);
  }
);

test(
  "Anonymous streaming requests are rejected",
  async () => {
    const response = await fetch(
      `${BASE_URL}/agent/chat/stream`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          message: "Show my cart",
        }),
      }
    );

    assert.equal(response.status, 401);
  }
);

test(
  "Unknown bearer token is rejected",
  async () => {
    const response = await fetch(
      `${BASE_URL}/agent/chat`,
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${"A".repeat(43)}`,

          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          message: "Show my cart",
        }),
      }
    );

    assert.equal(response.status, 401);
  }
);

// =====================================================
// INPUT VALIDATION
// =====================================================

test(
  "Customer identity manipulation is rejected",
  async () => {
    const customer = await createCustomer();

    const response = await fetch(
      `${BASE_URL}/agent/chat`,
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${customer.token}`,

          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          message: "Show my cart",

          userId: randomUUID(),
        }),
      }
    );

    assert.equal(response.status, 400);
  }
);

test(
  "Empty customer message is rejected",
  async () => {
    const customer = await createCustomer();

    const response = await fetch(
      `${BASE_URL}/agent/chat`,
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${customer.token}`,

          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          message: "    ",
        }),
      }
    );

    assert.equal(response.status, 400);
  }
);

test(
  "Approval without conversation is rejected",
  async () => {
    const customer = await createCustomer();

    const response = await fetch(
      `${BASE_URL}/agent/chat`,
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${customer.token}`,

          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          message: "Yes",

          approvalRequestId: randomUUID(),
        }),
      }
    );

    assert.equal(response.status, 400);
  }
);

// =====================================================
// CONVERSATION ISOLATION
// =====================================================

test(
  "Another customer cannot access a conversation",
  async () => {
    const first = await createCustomer();

    const second = await createCustomer();

    await chat(first, "Show my cart");

    const response = await fetch(
      `${BASE_URL}/agent/chat`,
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${second.token}`,

          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          message: "Show my cart",

          conversationId:
            first.conversationId,
        }),
      }
    );

    assert.ok(
      [403, 404].includes(response.status),
      `Unexpected HTTP status ${response.status}`
    );
  }
);

// =====================================================
// REAL SSE EVENT STREAM
// =====================================================

test(
  "Streaming chat returns incremental MCP tool events",
  async () => {
    const customer = await createCustomer();

    await chat(customer, SEARCH_MESSAGE);

    const started = performance.now();

    const response = await fetch(
      `${BASE_URL}/agent/chat/stream`,
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${customer.token}`,

          "Content-Type": "application/json",

          Accept: "text/event-stream",
        },

        body: JSON.stringify({
          message: "Add option 1",

          conversationId:
            customer.conversationId,
        }),

        signal: AbortSignal.timeout(60000),
      }
    );

    assert.equal(response.status, 200);

    assert.ok(
      response.headers
        .get("content-type")
        ?.includes("text/event-stream")
    );

    assert.ok(response.body);

    const reader = response.body.getReader();

    const decoder = new TextDecoder();

    const events = [];

    let buffer = "";

    let chunks = 0;

    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      chunks++;

      buffer += decoder.decode(value, {
        stream: true,
      });

      buffer = buffer.replace(/\r\n/g, "\n");

      let separator;

      while (
        (separator = buffer.indexOf("\n\n")) !== -1
      ) {
        const block = buffer.slice(0, separator);

        buffer = buffer.slice(separator + 2);

        if (block.startsWith(":")) {
          continue;
        }

        const lines = block.split("\n");

        const eventLine = lines.find(
          line => line.startsWith("event:")
        );

        const dataLine = lines.find(
          line => line.startsWith("data:")
        );

        if (!eventLine || !dataLine) {
          continue;
        }

        const event = eventLine.slice(6).trim();

        const data = JSON.parse(
          dataLine.slice(5).trim()
        );

        events.push({
          event,

          data,

          chunk: chunks,

          receivedAtMs: Math.round(
            performance.now() - started
          ),
        });
      }
    }

    console.table(
      events.map(entry => ({
        event: entry.event,

        tool: entry.data.toolName ?? "",

        chunk: entry.chunk,

        receivedAtMs: entry.receivedAtMs,
      }))
    );

    const names = events.map(
      entry => entry.event
    );

    assert.deepEqual(names, [
      "conversation",
      "status",
      "tool_start",
      "tool_complete",
      "tool_start",
      "tool_complete",
      "result",
      "done",
    ]);

    const toolStarts = events.filter(
      entry => entry.event === "tool_start"
    );

    assert.deepEqual(
      toolStarts.map(entry => entry.data.toolName),
      [
        "search_restaurants",
        "add_to_cart",
      ]
    );

    const result = events.find(
      entry => entry.event === "result"
    );

    assert.ok(result);

    assert.equal(
      result.data.status,
      "COMPLETED"
    );

    assert.ok(
      result.data.message.includes("272")
    );

    assert.equal(
      result.data.conversationId,
      customer.conversationId
    );

    const completed = events.filter(
      entry => entry.event === "tool_complete"
    );

    assert.ok(
      completed.every(
        entry => entry.data.success === true
      )
    );

    assert.equal(
      events.at(-1).data.completed,
      true
    );

    assert.ok(
      toolStarts[0].chunk < result.chunk,
      "Tool start and final response arrived together."
    );

    console.log("Received network chunks:", chunks);
  }
);

// =====================================================
// MULTI-TURN CART AND REPLACEMENT
// =====================================================

test(
  "Multi-turn cart editing and budget warnings work",
  async () => {
    const customer = await createCustomer();

    await prepareCart(customer);

    const update = await chat(
      customer,
      "Make it two"
    );

    assert.equal(update.status, "COMPLETED");

    assert.ok(update.message.includes("544"));

    assert.ok(update.message.includes("44"));

    const replacement = await chat(
      customer,
      "Swap the dosa for something less spicy"
    );

    assert.equal(
      replacement.status,
      "COMPLETED"
    );

    assert.ok(
      replacement.toolsUsed.includes("get_menu")
    );

    assert.ok(
      replacement.toolsUsed.includes("add_to_cart")
    );

    assert.ok(
      replacement.message.includes("2/5")
    );
  }
);

// =====================================================
// CHECKOUT APPROVAL
// =====================================================

test(
  "Checkout requires approval and blocks replay",
  async () => {
    const customer = await createCustomer();

    await prepareCart(customer);

    const preview = await chat(
      customer,
      "Checkout"
    );

    assert.equal(
      preview.status,
      "APPROVAL_REQUIRED"
    );

    assert.ok(preview.approvalRequestId);

    assert.equal(await countOrders(customer), 0);

    assert.equal(
      Object.hasOwn(preview, "confirmationId"),
      false
    );

    assert.equal(
      Object.hasOwn(preview, "secondApprovalId"),
      false
    );

    const placed = await chat(
      customer,
      "Yes",
      preview.approvalRequestId
    );

    assert.equal(placed.status, "COMPLETED");

    assert.ok(placed.orderId);

    assert.equal(await countOrders(customer), 1);

    const replay = await chat(
      customer,
      "Yes",
      preview.approvalRequestId
    );

    assert.equal(replay.status, "ERROR");

    assert.equal(await countOrders(customer), 1);
  }
);

// =====================================================
// HIGH-VALUE DOUBLE APPROVAL
// =====================================================

test(
  "Orders above INR 2000 require two approvals",
  async () => {
    const customer = await createCustomer();

    await prepareCart(customer);

    await chat(customer, "Make it eight");

    const preview = await chat(
      customer,
      "Checkout"
    );

    assert.equal(
      preview.status,
      "APPROVAL_REQUIRED"
    );

    assert.ok(preview.message.includes("2176"));

    assert.ok(preview.approvalRequestId);

    const first = await chat(
      customer,
      "Yes",
      preview.approvalRequestId
    );

    assert.equal(
      first.status,
      "SECOND_APPROVAL_REQUIRED"
    );

    assert.ok(first.approvalRequestId);

    assert.notEqual(
      first.approvalRequestId,
      preview.approvalRequestId
    );

    assert.equal(await countOrders(customer), 0);

    const second = await chat(
      customer,
      "Yes",
      first.approvalRequestId
    );

    assert.equal(second.status, "COMPLETED");

    assert.ok(second.orderId);

    assert.equal(await countOrders(customer), 1);

    const order = await getOrder(
      second.orderId
    );

    assert.equal(order.totalAmount, 2176);
  }
);

// =====================================================
// TRACKING AND CANCELLATION
// =====================================================

test(
  "Customer can track and explicitly cancel an order",
  async () => {
    const customer = await createCustomer();

    await prepareCart(customer);

    const preview = await chat(
      customer,
      "Checkout"
    );

    const placed = await chat(
      customer,
      "Yes",
      preview.approvalRequestId
    );

    assert.ok(placed.orderId);

    const tracking = await chat(
      customer,
      "Track my latest order"
    );

    assert.equal(tracking.status, "COMPLETED");

    assert.equal(
      tracking.orderId,
      placed.orderId
    );

    assert.ok(
      tracking.toolsUsed.includes("track_order")
    );

    const cancellation = await chat(
      customer,
      "Cancel my latest order"
    );

    assert.equal(
      cancellation.status,
      "CANCELLATION_APPROVAL_REQUIRED"
    );

    assert.ok(cancellation.approvalRequestId);

    const before = await getOrder(
      placed.orderId
    );

    assert.notEqual(
      before.status,
      "CANCELLED"
    );

    const confirmed = await chat(
      customer,
      "Yes",
      cancellation.approvalRequestId
    );

    assert.equal(confirmed.status, "COMPLETED");

    const afterCancellation = await getOrder(
      placed.orderId
    );

    assert.equal(
      afterCancellation.status,
      "CANCELLED"
    );

    assert.ok(afterCancellation.cancelledAt);

    const finalTracking = await chat(
      customer,
      "Track my latest order"
    );

    assert.ok(
      finalTracking.message
        .toLowerCase()
        .includes("cancelled")
    );
  }
);

test(
  "Another customer cannot track or cancel an order",
  async () => {
    const owner = await createCustomer();

    const other = await createCustomer();

    await prepareCart(owner);

    const preview = await chat(
      owner,
      "Checkout"
    );

    const placed = await chat(
      owner,
      "Yes",
      preview.approvalRequestId
    );

    assert.ok(placed.orderId);

    const tracking = await chat(
      other,
      `Track order ${placed.orderId}`
    );

    assert.equal(tracking.status, "ERROR");

    assert.ok(!tracking.orderId);

    const cancellation = await chat(
      other,
      `Cancel order ${placed.orderId}`
    );

    assert.ok(!cancellation.approvalRequestId);

    const order = await getOrder(
      placed.orderId
    );

    assert.notEqual(
      order.status,
      "CANCELLED"
    );
  }
);

// =====================================================
// APPROVAL INVALIDATION
// =====================================================

test(
  "Cart modification invalidates checkout approval",
  async () => {
    const customer = await createCustomer();

    await prepareCart(customer);

    const preview = await chat(
      customer,
      "Checkout"
    );

    assert.ok(preview.approvalRequestId);

    await chat(customer, "Make it two");

    const oldApproval = await chat(
      customer,
      "Yes",
      preview.approvalRequestId
    );

    assert.equal(oldApproval.status, "ERROR");

    assert.equal(await countOrders(customer), 0);
  }
);

// =====================================================
// CUSTOMER REJECTION
// =====================================================

test(
  "Declining checkout preserves the cart",
  async () => {
    const customer = await createCustomer();

    await prepareCart(customer);

    const preview = await chat(
      customer,
      "Checkout"
    );

    const decline = await chat(
      customer,
      "No",
      preview.approvalRequestId
    );

    assert.ok(!decline.orderId);

    assert.equal(await countOrders(customer), 0);

    const cart = await chat(
      customer,
      "Show my cart"
    );

    assert.ok(cart.message.includes("272"));
  }
);

// =====================================================
// REAL APPROVAL EXPIRATION
// =====================================================

test(
  "Expired approval cannot place an order",
  {
    skip: process.env.RUN_AGENT_EXPIRY_TEST !== "1",

    timeout: 360000,
  },

  async () => {
    const customer = await createCustomer();

    await prepareCart(customer);

    const preview = await chat(
      customer,
      "Checkout"
    );

    assert.ok(preview.approvalRequestId);

    console.log(
      "Waiting for the five-minute confirmation to expire."
    );

    await new Promise(
      resolve => setTimeout(resolve, 310000)
    );

    const expired = await chat(
      customer,
      "Yes",
      preview.approvalRequestId
    );

    assert.equal(expired.status, "ERROR");

    assert.equal(await countOrders(customer), 0);
  }
);