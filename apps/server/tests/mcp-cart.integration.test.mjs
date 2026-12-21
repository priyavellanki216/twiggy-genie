import test from "node:test";
import assert from "node:assert/strict";

import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

const base = "http://127.0.0.1:4000";

let owner;
let other;

// Create an independent authenticated evaluation customer.
async function connect() {
  const response = await fetch(base + "/api/eval/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      city: "Bengaluru",
      diet: "veg",
      allergens: ["peanut"],
      budget: 300,
    }),
    signal: AbortSignal.timeout(10000),
  });

  assert.ok(
    response.ok,
    "Token endpoint HTTP " + response.status
  );

  const { token } = await response.json();

  assert.ok(
    typeof token === "string" && token.length === 43
  );

  const client = new Client({
    name: "cart-tests",
    version: "1.0.0",
  });

  await client.connect(
    new StreamableHTTPClientTransport(
      new URL("/mcp", base),
      {
        requestInit: {
          headers: {
            Authorization: "Bearer " + token,
          },
        },
      }
    )
  );

  return client;
}

test.before(async () => {
  owner = await connect();
  other = await connect();
});

test.after(async () => {
  await Promise.all([
    owner?.close(),
    other?.close(),
  ]);
});

// Execute cart operations and independently verify totals.
async function cart(args, client = owner) {
  const result = await client.callTool({
    name:
      args === undefined
        ? "view_cart"
        : "add_to_cart",

    arguments: args ?? {},
  });

  assert.notEqual(
    result.isError,
    true,
    result.content?.[0]?.text
  );

  const data = result.structuredContent;

  assert.ok(data);

  assert.equal(
    data.distinctItems,
    data.items.length
  );

  assert.equal(
    data.totalQuantity,
    data.items.reduce(
      (sum, item) => sum + item.quantity,
      0
    )
  );

  assert.equal(
    data.totalAmount,
    data.items.reduce(
      (sum, item) => sum + item.subtotal,
      0
    )
  );

  for (const item of data.items) {
    assert.equal(
      item.subtotal,
      item.quantity * item.unitPrice
    );
  }

  return data;
}

// Each test begins with an empty owner cart.
test.beforeEach(async () => {
  const current = await cart();

  if (current.items.length > 0) {
    await cart({ action: "CLEAR" });
  }
});

const dosa = {
  dishId: "D2114",
  quantity: 1,
};

// Test 1
test("Both cart tools publish input and output schemas", async () => {
  const { tools } = await owner.listTools();

  for (const name of ["add_to_cart", "view_cart"]) {
    const tool = tools.find(
      (item) => item.name === name
    );

    assert.ok(tool);

    assert.equal(tool.inputSchema.type, "object");
    assert.equal(tool.outputSchema.type, "object");

    assert.equal(
      tool.annotations?.readOnlyHint,
      name === "view_cart"
    );

    assert.equal(
      tool.inputSchema.properties?.userId,
      undefined
    );
  }
});

// Test 2
test("Independent users and read-only cart retrieval", async () => {
  const secondCart = await cart(undefined, other);

  assert.deepEqual(secondCart.items, []);
  assert.equal(secondCart.totalAmount, 0);

  const firstCart = await cart(dosa);

  assert.notEqual(
    firstCart.cartId,
    secondCart.cartId
  );

  assert.deepEqual(
    await cart(),
    firstCart
  );

  assert.deepEqual(
    await cart(undefined, other),
    secondCart
  );
});

// Test 3
test("ADD increments, UPDATE sets quantity and recalculates budget", async () => {
  const first = await cart(dosa);

  assert.equal(first.totalAmount, 272);
  assert.equal(first.totalQuantity, 1);
  assert.equal(first.overBudget, false);
  assert.equal(first.allItemsEligible, true);

  const second = await cart({
    ...dosa,
    action: "ADD",
  });

  assert.equal(second.version, first.version + 1);
  assert.equal(second.distinctItems, 1);
  assert.equal(second.totalQuantity, 2);
  assert.equal(second.totalAmount, 544);
  assert.equal(second.overBudget, true);
  assert.equal(second.budgetExcess, 244);

  const updated = await cart({
    ...dosa,
    action: "UPDATE",
  });

  assert.equal(updated.totalQuantity, 1);
  assert.equal(updated.totalAmount, 272);
  assert.equal(updated.budgetExcess, 0);
  assert.equal(updated.overBudget, false);
});

// Test 4
test("REPLACE keeps quantity and reduces spice", async () => {
  const original = await cart({
    ...dosa,
    quantity: 2,
  });

  assert.equal(original.items[0].spiceLevel, 4);

  const result = await cart({
    action: "REPLACE",
    dishId: "D2114",
    newDishId: "D2101",
  });

  assert.equal(result.distinctItems, 1);
  assert.equal(result.items[0].dishId, "D2101");
  assert.equal(result.items[0].spiceLevel, 2);
  assert.equal(result.totalQuantity, 2);
  assert.equal(result.totalAmount, 544);

  assert.equal(
    result.version,
    original.version + 1
  );
});

// Test 5
test("REMOVE preserves other dishes and CLEAR resets cart", async () => {
  await cart(dosa);

  await cart({
    dishId: "D2107",
  });

  const one = await cart({
    action: "REMOVE",
    dishId: "D2114",
  });

  assert.deepEqual(
    one.items.map((item) => item.dishId),
    ["D2107"]
  );

  assert.equal(one.totalAmount, 272);

  const empty = await cart({
    action: "CLEAR",
  });

  assert.deepEqual(empty.items, []);
  assert.equal(empty.restaurantId, null);
  assert.equal(empty.restaurantName, null);
  assert.equal(empty.totalAmount, 0);
  assert.equal(empty.allItemsEligible, false);
  assert.equal(empty.requiresDoubleApproval, false);

  assert.deepEqual(await cart(), empty);
});

// Test 6
test("Double approval starts above INR 2000", async () => {
  const exact = await cart({
    dishId: "D1354",
    quantity: 20,
  });

  assert.equal(exact.totalAmount, 2000);
  assert.equal(exact.requiresDoubleApproval, false);

  const above = await cart({
    dishId: "D1354",
    quantity: 1,
  });

  assert.equal(above.totalAmount, 2100);
  assert.equal(above.requiresDoubleApproval, true);

  console.log("INR 2000 double approval:", exact.requiresDoubleApproval);
  console.log("INR 2100 double approval:", above.requiresDoubleApproval);
});

// Tests 7–16
// Each rejected mutation must preserve the entire cart.
const rejectedOperations = [
  [
    "Peanut allergy",
    { dishId: "D2103" },
    "ALLERGEN_CONFLICT",
  ],

  [
    "Nonvegetarian dish",
    { dishId: "D2121" },
    "DIET_VIOLATION",
  ],

  [
    "Closed restaurant",
    { dishId: "D0305" },
    "RESTAURANT_CLOSED",
  ],

  [
    "Mixed restaurant",
    { dishId: "D0001" },
    "RESTAURANT_CONFLICT",
  ],

  [
    "Unsafe replacement",
    {
      action: "REPLACE",
      dishId: "D2114",
      newDishId: "D2103",
    },
    "ALLERGEN_CONFLICT",
  ],

  [
    "Missing update quantity",
    {
      action: "UPDATE",
      dishId: "D2114",
    },
    "INVALID_CART_OPERATION",
  ],

  [
    "Quantity overflow",
    {
      ...dosa,
      quantity: 100,
    },
    "QUANTITY_LIMIT",
  ],

  [
    "Price manipulation",
    {
      ...dosa,
      price: 1,
    },
  ],

  [
    "Customer identity manipulation",
    {
      ...dosa,
      userId: "other",
    },
  ],

  [
    "Zero quantity",
    {
      ...dosa,
      quantity: 0,
    },
  ],
];

for (const [label, args, code] of rejectedOperations) {
  test(
    label + " rejected without changing cart or version",
    async () => {
      const before = await cart(dosa);

      let result;

      try {
        result = await owner.callTool({
          name: "add_to_cart",
          arguments: args,
        });
      } catch (error) {
        // Schema rejection may be a protocol error.
        if (code || error.code !== -32602) {
          throw error;
        }
      }

      if (result) {
        assert.equal(
          result.isError,
          true,
          "Invalid operation was accepted."
        );

        const text = result.content
          .map((item) => item.text)
          .join(" ");

        if (code) {
          assert.ok(
            text.includes(code),
            text
          );
        } else {
          assert.match(
            text,
            /validation|invalid input|unrecognized|too small|invalid arguments/i
          );

          assert.doesNotMatch(
            text,
            /CART_RESULT_UNCERTAIN/
          );
        }
      } else {
        assert.equal(code, undefined);
      }

      const after = await cart();

      assert.deepEqual(
        after,
        before,
        "Rejected operation changed the cart."
      );
    }
  );
}