import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { prisma } from "../dist/lib/prisma.js";
import { hashToken } from "../dist/lib/security.js";

const BASE_URL = "http://localhost:4000/api";

// Protect against accidentally modifying a remote database.
const databaseUrl = new URL(process.env.DATABASE_URL);

if (
  !["127.0.0.1", "localhost"].includes(databaseUrl.hostname) ||
  databaseUrl.port !== "5433" ||
  databaseUrl.pathname !== "/twiggy_genie"
) {
  throw new Error("Integration tests require the local Twiggy database.");
}

async function request(path, method, token, body) {
  const headers = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined
      ? undefined
      : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  return {
    status: response.status,
    body: await response.json(),
  };
}

// Create an independent test customer.
async function createCustomer() {
  const signup = await request(
    "/auth/signup",
    "POST",
    null,
    {
      name: "Checkout Integration Test",
      email: `checkout-${randomUUID()}@example.com`,
      password: randomUUID(),

      profile: {
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      },
    }
  );

  assert.equal(signup.status, 201);

  const token = signup.body.data.token;

  const address = await request(
    "/addresses",
    "POST",
    token,
    {
      label: "Test",
      addressLine: "Simulated Checkout Address",
      city: "Bengaluru",
      latitude: 12.9716,
      longitude: 77.5946,
    }
  );

  assert.equal(address.status, 201);

  return {
    token,
    userId: signup.body.data.user.id,
  };
}

// Add one eligible dish and generate a preview.
async function prepareOrder(customer) {
  const added = await request(
    "/cart/items",
    "POST",
    customer.token,
    {
      dishId: "D2114",
      quantity: 1,
    }
  );

  assert.equal(added.status, 200);

  const preview = await request(
    "/orders/preview",
    "POST",
    customer.token,
    {}
  );

  assert.equal(preview.status, 200);
  assert.equal(preview.body.data.totalAmount, 272);
  assert.equal(preview.body.data.requiresDoubleApproval, false);

  return preview.body.data.confirmationId;
}

test("Standard order succeeds with one confirmation", async () => {
  const customer = await createCustomer();
  const confirmationId = await prepareOrder(customer);

  const result = await request(
    "/orders/place",
    "POST",
    customer.token,
    { confirmationId }
  );

  assert.equal(result.status, 201);
  assert.equal(result.body.data.orderPlaced, true);
  assert.equal(result.body.data.order.totalAmount, 272);

  const cart = await request(
    "/cart",
    "GET",
    customer.token
  );

  assert.equal(cart.body.data.totalQuantity, 0);
});

test("Missing confirmation is rejected", async () => {
  const customer = await createCustomer();

  const result = await request(
    "/orders/place",
    "POST",
    customer.token,
    {}
  );

  assert.equal(result.status, 400);

  assert.equal(
    result.body.error.code,
    "INVALID_CONFIRMATION_INPUT"
  );
});

test("Another customer cannot use a confirmation", async () => {
  const owner = await createCustomer();
  const other = await createCustomer();

  const confirmationId = await prepareOrder(owner);

  const result = await request(
    "/orders/place",
    "POST",
    other.token,
    { confirmationId }
  );

  assert.equal(result.status, 409);

  assert.equal(
    result.body.error.code,
    "INVALID_CONFIRMATION"
  );

  const cart = await request(
    "/cart",
    "GET",
    owner.token
  );

  assert.equal(cart.body.data.totalQuantity, 1);
});

test("Expired confirmation is rejected", async () => {
  const customer = await createCustomer();
  const confirmationId = await prepareOrder(customer);

  // Backdate only this newly created test confirmation.
  const now = Date.now();

  const updated =
    await prisma.orderConfirmation.updateMany({
      where: {
        userId: customer.userId,
        tokenHash: hashToken(confirmationId),
        status: "PENDING",
      },

      data: {
        createdAt: new Date(now - 600000),
        expiresAt: new Date(now - 300000),
      },
    });

  assert.equal(updated.count, 1);

  const result = await request(
    "/orders/place",
    "POST",
    customer.token,
    { confirmationId }
  );

  assert.equal(result.status, 410);

  assert.equal(
    result.body.error.code,
    "CONFIRMATION_EXPIRED"
  );
});

test("Cart edit invalidates the previous preview", async () => {
  const customer = await createCustomer();
  const confirmationId = await prepareOrder(customer);

  const update = await request(
    "/cart/items/D2114",
    "PATCH",
    customer.token,
    { quantity: 2 }
  );

  assert.equal(update.status, 200);

  const result = await request(
    "/orders/place",
    "POST",
    customer.token,
    { confirmationId }
  );

  assert.equal(result.status, 409);

  assert.equal(
    result.body.error.code,
    "CONFIRMATION_INVALIDATED"
  );
});

test("Concurrent placement creates exactly one order", async () => {
  const customer = await createCustomer();
  const confirmationId = await prepareOrder(customer);

  const results = await Promise.all([
    request(
      "/orders/place",
      "POST",
      customer.token,
      { confirmationId }
    ),

    request(
      "/orders/place",
      "POST",
      customer.token,
      { confirmationId }
    ),
  ]);

  const successes = results.filter(
    (result) => result.status === 201
  );

  const rejected = results.filter(
    (result) => result.status === 409
  );

  assert.equal(successes.length, 1);
  assert.equal(rejected.length, 1);

  const count = await prisma.order.count({
    where: {
      userId: customer.userId,
    },
  });

  assert.equal(count, 1);
});

test("Completed confirmation cannot be reused", async () => {
  const customer = await createCustomer();
  const confirmationId = await prepareOrder(customer);

  const first = await request(
    "/orders/place",
    "POST",
    customer.token,
    { confirmationId }
  );

  assert.equal(first.status, 201);

  const replay = await request(
    "/orders/place",
    "POST",
    customer.token,
    { confirmationId }
  );

  assert.equal(replay.status, 409);

  assert.equal(
    replay.body.error.code,
    "CONFIRMATION_ALREADY_USED"
  );
});

test.after(async () => {
  await prisma.$disconnect();
});

// =====================================================
// ORDER TRACKING AND CANCELLATION TESTS
// =====================================================

async function createPlacedOrder() {
  const customer = await createCustomer();

  const confirmationId = await prepareOrder(customer);

  const placed = await request(
    "/orders/place",
    "POST",
    customer.token,
    { confirmationId }
  );

  assert.equal(placed.status, 201);

  return {
    customer,
    orderId: placed.body.data.order.id,
  };
}

test("Customer can track their own order", async () => {
  const { customer, orderId } = await createPlacedOrder();

  const result = await request(
    `/orders/${orderId}`,
    "GET",
    customer.token
  );

  assert.equal(result.status, 200);
  assert.equal(result.body.data.id, orderId);
  assert.equal(result.body.data.totalAmount, 272);
  assert.equal(result.body.data.status, "PLACED");
  assert.equal(result.body.data.canCancel, true);
});

test("Customer can cancel a newly placed order", async () => {
  const { customer, orderId } = await createPlacedOrder();

  const result = await request(
    `/orders/${orderId}/cancel`,
    "POST",
    customer.token,
    {
      reason: "Integration test cancellation",
    }
  );

  assert.equal(result.status, 200);
  assert.equal(result.body.data.status, "CANCELLED");

  const tracked = await request(
    `/orders/${orderId}`,
    "GET",
    customer.token
  );

  assert.equal(tracked.body.data.status, "CANCELLED");
  assert.equal(tracked.body.data.canCancel, false);
  assert.equal(tracked.body.data.nextStatusAt, null);

  assert.deepEqual(
    tracked.body.data.events.map((event) => event.status),
    ["PLACED", "CANCELLED"]
  );
});

test("Duplicate cancellation is rejected", async () => {
  const { customer, orderId } = await createPlacedOrder();

  const first = await request(
    `/orders/${orderId}/cancel`,
    "POST",
    customer.token,
    {}
  );

  assert.equal(first.status, 200);

  const second = await request(
    `/orders/${orderId}/cancel`,
    "POST",
    customer.token,
    {}
  );

  assert.equal(second.status, 409);

  assert.equal(
    second.body.error.code,
    "ORDER_ALREADY_CANCELLED"
  );
});

test("Another customer cannot track an order", async () => {
  const { orderId } = await createPlacedOrder();

  const otherCustomer = await createCustomer();

  const result = await request(
    `/orders/${orderId}`,
    "GET",
    otherCustomer.token
  );

  assert.equal(result.status, 404);

  assert.equal(
    result.body.error.code,
    "ORDER_NOT_FOUND"
  );
});

test("Another customer cannot cancel an order", async () => {
  const { customer, orderId } = await createPlacedOrder();

  const otherCustomer = await createCustomer();

  const result = await request(
    `/orders/${orderId}/cancel`,
    "POST",
    otherCustomer.token,
    {}
  );

  assert.equal(result.status, 404);

  const originalOrder = await request(
    `/orders/${orderId}`,
    "GET",
    customer.token
  );

  assert.notEqual(
    originalOrder.body.data.status,
    "CANCELLED"
  );
});

test("Order history contains only customer-owned orders", async () => {
  const { customer, orderId } = await createPlacedOrder();

  const history = await request(
    "/orders",
    "GET",
    customer.token
  );

  assert.equal(history.status, 200);
  assert.equal(history.body.data.count, 1);
  assert.equal(history.body.data.orders[0].id, orderId);
});