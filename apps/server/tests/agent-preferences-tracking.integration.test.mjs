import "dotenv/config";

import assert from "node:assert/strict";

import {
  test,
  after,
} from "node:test";

import {
  randomUUID,
} from "node:crypto";

import {
  prisma,
} from "../dist/lib/prisma.js";

// =====================================================
// LOCAL TEST CONFIGURATION
// =====================================================

const BASE_URL = "http://127.0.0.1:4000/api";

const SEARCH_MESSAGE =
  "Find spicy vegetarian food under 300 rupees " +
  "that arrives within 30 minutes. " +
  "I am allergic to peanuts. Show me the best options.";

const databaseUrl = new URL(
  process.env.DATABASE_URL
);

assert.ok(
  ["127.0.0.1", "localhost"].includes(
    databaseUrl.hostname
  ),
  "Only local PostgreSQL is permitted."
);

assert.equal(databaseUrl.port, "5433");

assert.equal(
  databaseUrl.pathname,
  "/twiggy_genie"
);

assert.notEqual(
  process.env.NODE_ENV,
  "production"
);

// =====================================================
// HTTP REQUEST HELPER
// =====================================================

async function request(
  endpoint,
  {
    method = "GET",
    token,
    body,
    timeout = 120000,
  } = {}
) {
  const response = await fetch(
    `${BASE_URL}${endpoint}`,
    {
      method,

      headers: {
        "Content-Type": "application/json",

        ...(token
          ? {
              Authorization: `Bearer ${token}`,
            }
          : {}),
      },

      ...(body !== undefined
        ? {
            body: JSON.stringify(body),
          }
        : {}),

      redirect: "error",

      signal: AbortSignal.timeout(timeout),
    }
  );

  const result = await response.json();

  if (!response.ok || result.success === false) {
    throw new Error(
      `${endpoint} failed with HTTP ` +
      `${response.status} ` +
      `${result.error?.code ?? "UNKNOWN"}`
    );
  }

  return result.data ?? result;
}

// =====================================================
// ISOLATED TEST CUSTOMER
// =====================================================

async function createCustomer() {
  const email =
    `g2-g3-${randomUUID()}@example.com`;

  const customer = await request(
    "/auth/signup",
    {
      method: "POST",

      body: {
        name: "Genie Integration Customer",

        email,

        password: randomUUID(),

        profile: {
          diet: "veg",

          allergens: ["peanut"],

          city: "Bengaluru",

          budget: 500,
        },
      },
    }
  );

  assert.ok(customer.user?.id);

  assert.ok(customer.token);

  const userId = customer.user.id;

  // Confirm the HTTP server created this customer
  // in the same local database used by this test.

  const localUser = await prisma.user.findUnique({
    where: {
      id: userId,
    },

    select: {
      id: true,
    },
  });

  assert.ok(
    localUser,
    "Customer missing from local database."
  );

  const address = await prisma.address.findFirst({
    where: {
      userId,

      isDefault: true,
    },
  });

  if (!address) {
    await prisma.address.create({
      data: {
        userId,

        label: "Home",

        addressLine:
          "Integration Test Address, Bengaluru",

        city: "Bengaluru",

        latitude: 12.9716,

        longitude: 77.5946,

        isDefault: true,
      },
    });
  }

  const mcp = await request(
    "/auth/mcp-token",
    {
      method: "POST",

      token: customer.token,

      body: {},
    }
  );

  assert.ok(mcp.token);

  return {
    userId,

    webToken: customer.token,

    token: mcp.token,

    conversationId: undefined,
  };
}

// =====================================================
// GENIE CHAT HELPER
// =====================================================

async function chat(
  customer,
  message,
  approvalRequestId
) {
  const result = await request(
    "/agent/chat",
    {
      method: "POST",

      token: customer.token,

      body: {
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
      },
    }
  );

  assert.ok(
    result.conversationId,
    "Conversation ID missing."
  );

  assert.equal(
    typeof result.message,
    "string"
  );

  customer.conversationId =
    result.conversationId;

  console.log("\nCustomer:", message);

  console.log("Genie:", result.message);

  console.log("Status:", result.status);

  return result;
}

// =====================================================
// DATABASE VERIFICATION
// =====================================================

async function getCartItems(customer) {
  const cart = await prisma.cart.findUnique({
    where: {
      userId: customer.userId,
    },

    select: {
      items: {
        select: {
          dishId: true,

          quantity: true,
        },
      },
    },
  });

  return cart?.items ?? [];
}

async function countOrders(customer) {
  return prisma.order.count({
    where: {
      userId: customer.userId,
    },
  });
}

async function getOrder(
  customer,
  orderId
) {
  return prisma.order.findFirst({
    where: {
      id: orderId,

      userId: customer.userId,
    },

    include: {
      items: true,
    },
  });
}

// =====================================================
// REAL CHECKOUT THROUGH GENIE
// =====================================================

async function placeTestOrder(customer) {
  const discovery = await chat(
    customer,
    SEARCH_MESSAGE
  );

  assert.equal(
    discovery.status,
    "COMPLETED"
  );

  const addition = await chat(
    customer,
    "Add option 1"
  );

  assert.notEqual(
    addition.status,
    "ERROR"
  );

  const cart = await getCartItems(customer);

  assert.equal(cart.length, 1);

  assert.equal(cart[0].quantity, 1);

  const preview = await chat(
    customer,
    "Checkout"
  );

  assert.ok(
    preview.approvalRequestId,
    "Checkout approval request missing."
  );

  assert.equal(
    await countOrders(customer),
    0,
    "Order created before approval."
  );

  const placed = await chat(
    customer,
    "Yes",
    preview.approvalRequestId
  );

  assert.ok(
    placed.orderId,
    "Order placement failed."
  );

  assert.equal(
    await countOrders(customer),
    1
  );

  const order = await getOrder(
    customer,
    placed.orderId
  );

  assert.ok(order);

  assert.equal(order.items.length, 1);

  assert.equal(
    order.items[0].dishId,
    cart[0].dishId
  );

  return order;
}

// =====================================================
// SERVER-SENT EVENTS HELPER
// =====================================================

async function connectTracking(
  orderId,
  webToken,
  timeout = 240000
) {
  return fetch(
    `${BASE_URL}/orders/${orderId}/events`,
    {
      method: "GET",

      headers: {
        Accept: "text/event-stream",

        ...(webToken
          ? {
              Authorization:
                `Bearer ${webToken}`,
            }
          : {}),
      },

      redirect: "error",

      cache: "no-store",

      signal: AbortSignal.timeout(timeout),
    }
  );
}

async function readTrackingEvents(
  response,
  orderId
) {
  assert.equal(response.status, 200);

  assert.match(
    response.headers.get("content-type") ?? "",
    /text\/event-stream/i
  );

  assert.ok(
    response.body,
    "Tracking response body missing."
  );

  const reader = response.body.getReader();

  const decoder = new TextDecoder();

  const statuses = [];

  let buffer = "";

  let terminalReceived = false;

  const allowedStatuses = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ];

  try {
    while (true) {
      const {
        value,
        done,
      } = await reader.read();

      if (done) {
        break;
      }

      buffer += decoder.decode(
        value,
        {
          stream: true,
        }
      );

      buffer = buffer.replace(/\r\n/g, "\n");

      let boundary;

      while (
        (boundary = buffer.indexOf("\n\n")) !== -1
      ) {
        const block = buffer.slice(
          0,
          boundary
        );

        buffer = buffer.slice(
          boundary + 2
        );

        const data = block
          .split("\n")
          .filter(
            line => line.startsWith("data:")
          )
          .map(
            line => line.slice(5).trimStart()
          )
          .join("\n");

        if (!data) {
          continue;
        }

        const event = JSON.parse(data);

        assert.equal(
          event.id,
          orderId,
          "Incorrect order received through SSE."
        );

        assert.ok(
          allowedStatuses.includes(event.status),
          "Unexpected order status."
        );

        const previous =
          statuses.at(-1);

        if (previous) {
          assert.ok(
            allowedStatuses.indexOf(event.status) >
              allowedStatuses.indexOf(previous),
            "Duplicate or backwards order transition."
          );
        }

        statuses.push(event.status);

        console.log(
          "[LIVE TRACKING]",
          event.status,
          new Date().toLocaleTimeString()
        );

        if (event.status === "DELIVERED") {
          terminalReceived = true;
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);

    reader.releaseLock();
  }

  assert.ok(
    terminalReceived,
    "Stream ended before delivery."
  );

  assert.ok(
    statuses.length >= 2,
    "No live status transition observed."
  );

  assert.equal(
    statuses.at(-1),
    "DELIVERED"
  );

  return statuses;
}

// =====================================================
// G2.1 — NEW CUSTOMER PREFERENCE SAFETY
// =====================================================

test(
  "G2.1 - New customer has no previous favourite",
  async () => {
    const customer = await createCustomer();

    const result = await chat(
      customer,
      "What is my usual?"
    );

    assert.equal(
      result.status,
      "CLARIFICATION_REQUIRED"
    );

    assert.equal(
      await countOrders(customer),
      0
    );

    assert.equal(
      (await getCartItems(customer)).length,
      0
    );

    assert.ok(!result.approvalRequestId);

    assert.ok(!result.orderId);

    console.log(
      "New customer preference safety: PASS"
    );
  }
);

// =====================================================
// G3.1 — ANONYMOUS SSE REJECTION
// =====================================================

test(
  "G3.1 - Anonymous order tracking is rejected",
  async () => {
    const response = await connectTracking(
      randomUUID(),
      undefined,
      10000
    );

    try {
      assert.equal(response.status, 401);
    } finally {
      await response.body?.cancel();
    }

    console.log(
      "Anonymous tracking rejection: PASS"
    );
  }
);

// =====================================================
// G3.2 — INVALID TOKEN REJECTION
// =====================================================

test(
  "G3.2 - Invalid tracking bearer token is rejected",
  async () => {
    const response = await connectTracking(
      randomUUID(),
      "A".repeat(43),
      10000
    );

    try {
      assert.equal(response.status, 401);
    } finally {
      await response.body?.cancel();
    }

    console.log(
      "Invalid tracking token rejection: PASS"
    );
  }
);

// =====================================================
// G3 + G2 — COMPLETE ORDER LIFECYCLE
// =====================================================

test(
  "G3 live tracking and G2 delivered-order memory",
  {
    timeout: 360000,
  },

  async () => {
    console.log(
      "\n===== CREATING TWO CUSTOMERS ====="
    );

    const owner = await createCustomer();

    const other = await createCustomer();

    assert.notEqual(
      owner.userId,
      other.userId
    );

    console.log(
      "\n===== PLACING LOCAL TEST ORDER ====="
    );

    const order = await placeTestOrder(owner);

    const purchasedDish = order.items[0];

    console.log(
      "Purchased dish:",
      purchasedDish.dishName
    );

    console.log(
      "Order amount:",
      order.totalAmount
    );

    // -------------------------------------------------
    // G3.3 — CUSTOMER ISOLATION
    // -------------------------------------------------

    console.log(
      "\n===== CROSS-CUSTOMER TRACKING ====="
    );

    const forbidden = await connectTracking(
      order.id,
      other.webToken,
      10000
    );

    try {
      assert.equal(
        forbidden.status,
        404,
        "Another user accessed the order stream."
      );
    } finally {
      await forbidden.body?.cancel();
    }

    console.log(
      "Customer tracking isolation: PASS"
    );

    // -------------------------------------------------
    // G3.4 — AUTHENTICATED STREAM
    // -------------------------------------------------

    console.log(
      "\n===== LIVE SSE CONNECTION ====="
    );

    const stream = await connectTracking(
      order.id,
      owner.webToken
    );

    assert.equal(stream.status, 200);

    console.log(
      "Authenticated SSE connection: PASS"
    );

    console.log(
      "Waiting for the real order simulator..."
    );

    // -------------------------------------------------
    // G3.5 — AUTOMATIC DELIVERY UPDATES
    // -------------------------------------------------

    const statuses = await readTrackingEvents(
      stream,
      order.id
    );

    console.table(
      statuses.map(
        (status, index) => ({
          sequence: index + 1,

          status,
        })
      )
    );

    console.log(
      "Automatic order updates: PASS"
    );

    console.log(
      "Terminal stream closure: PASS"
    );

    const delivered = await getOrder(
      owner,
      order.id
    );

    assert.ok(delivered);

    assert.equal(
      delivered.status,
      "DELIVERED"
    );

    assert.ok(delivered.deliveredAt);

    // -------------------------------------------------
    // G2.2 — NEW CONVERSATION MEMORY
    // -------------------------------------------------

    console.log(
      "\n===== PAST ORDER MEMORY ====="
    );

    const originalConversation =
      owner.conversationId;

    owner.conversationId = undefined;

    const preference = await chat(
      owner,
      "What is my usual?"
    );

    assert.notEqual(
      owner.conversationId,
      originalConversation,
      "A new conversation was expected."
    );

    assert.notEqual(
      preference.status,
      "ERROR"
    );

    assert.ok(
      preference.message.includes(
        purchasedDish.dishName
      ),
      "Previously delivered dish was not remembered."
    );

    assert.ok(
      preference.message
        .toLowerCase()
        .includes("add my usual"),
      "Explicit add instruction missing."
    );

    console.log(
      "Cross-conversation preference memory: PASS"
    );

    // -------------------------------------------------
    // G2.3 — NO AUTOMATIC CART MODIFICATION
    // -------------------------------------------------

    const beforeAddition =
      await getCartItems(owner);

    assert.equal(
      beforeAddition.length,
      0,
      "Preference lookup unexpectedly modified the cart."
    );

    assert.equal(
      await countOrders(owner),
      1
    );

    assert.ok(!preference.orderId);

    assert.ok(!preference.approvalRequestId);

    console.log(
      "Recommendation without mutation: PASS"
    );

    // -------------------------------------------------
    // G2.4 — EXPLICIT ADD MY USUAL
    // -------------------------------------------------

    console.log(
      "\n===== EXPLICIT FAVOURITE ADDITION ====="
    );

    const added = await chat(
      owner,
      "Add my usual"
    );

    assert.notEqual(
      added.status,
      "ERROR"
    );

    const items = await getCartItems(owner);

    assert.equal(
      items.length,
      1
    );

    assert.equal(
      items[0].dishId,
      purchasedDish.dishId
    );

    assert.equal(
      items[0].quantity,
      1
    );

    assert.equal(
      await countOrders(owner),
      1,
      "Adding a favourite placed another order."
    );

    console.log(
      "Explicit favourite addition: PASS"
    );

    // -------------------------------------------------
    // G2.5 — PREFERENCE ISOLATION
    // -------------------------------------------------

    console.log(
      "\n===== PREFERENCE ISOLATION ====="
    );

    const otherPreference = await chat(
      other,
      "What is my usual?"
    );

    assert.equal(
      otherPreference.status,
      "CLARIFICATION_REQUIRED"
    );

    assert.ok(
      !otherPreference.message.includes(
        purchasedDish.dishName
      ),
      "Another customer's preference was disclosed."
    );

    assert.equal(
      (await getCartItems(other)).length,
      0
    );

    assert.equal(
      await countOrders(other),
      0
    );

    console.log(
      "Customer preference isolation: PASS"
    );

    // -------------------------------------------------
    // G2.6 — CHECKOUT STILL REQUIRES APPROVAL
    // -------------------------------------------------

    console.log(
      "\n===== FAVOURITE CHECKOUT SAFETY ====="
    );

    const preview = await chat(
      owner,
      "Checkout"
    );

    assert.ok(
      preview.approvalRequestId
    );

    assert.equal(
      await countOrders(owner),
      1
    );

    const declined = await chat(
      owner,
      "No",
      preview.approvalRequestId
    );

    assert.ok(!declined.orderId);

    assert.equal(
      await countOrders(owner),
      1
    );

    assert.equal(
      (await getCartItems(owner)).length,
      1
    );

    console.log(
      "Favourite checkout approval safety: PASS"
    );

    console.log(
      "\n===== G2 AND G3 INTEGRATION PASSED ====="
    );
  }
);

// =====================================================
// DATABASE CLEANUP
// =====================================================

after(async () => {
  await prisma.$disconnect();
});