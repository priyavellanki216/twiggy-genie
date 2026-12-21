import test from "node:test";
import assert from "node:assert/strict";

import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

const BASE_URL = "http://127.0.0.1:4000";

let client;

async function createEvaluationToken() {
  const response = await fetch(
    `${BASE_URL}/api/eval/token`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 300,
      }),
      signal: AbortSignal.timeout(10000),
    }
  );

  assert.ok(response.ok);

  const result = await response.json();

  assert.equal(typeof result.token, "string");

  return result.token;
}

async function search(filters = {}) {
  const result = await client.callTool({
    name: "search_restaurants",
    arguments: filters,
  });

  assert.notEqual(
    result.isError,
    true,
    result.content?.[0]?.text
  );

  assert.ok(result.structuredContent);

  return result.structuredContent;
}

test.before(async () => {
  const token = await createEvaluationToken();

  client = new Client({
    name: "twiggy-search-test-client",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(
    new URL("/mcp", BASE_URL),
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    }
  );

  await client.connect(transport);
});

test("MCP discovers search_restaurants with typed schemas", async () => {
  const result = await client.listTools();

  const tool = result.tools.find(
    (item) => item.name === "search_restaurants"
  );

  assert.ok(tool);
  assert.equal(tool.inputSchema.type, "object");
  assert.equal(tool.outputSchema.type, "object");

  assert.ok(tool.inputSchema.properties.maxPrice);
  assert.ok(tool.inputSchema.properties.maxEta);
  assert.ok(tool.inputSchema.properties.minSpice);

  assert.equal(
    tool.inputSchema.properties.userId,
    undefined
  );

  console.log(
    "Discovered tools:",
    result.tools.map((item) => item.name)
  );
});

test("Search respects authenticated customer profile", async () => {
  const result = await search({
    limit: 30,
  });

  assert.equal(result.city, "Bengaluru");
  assert.equal(result.defaultBudget, 300);
  assert.equal(result.locationSource, "DEFAULT_ADDRESS");

  assert.ok(result.restaurants.length > 0);

  for (const restaurant of result.restaurants) {
    assert.equal(restaurant.city, "Bengaluru");
    assert.equal(restaurant.isOpen, true);

    for (const dish of restaurant.recommendedDishes) {
      assert.equal(dish.vegType, "veg");
      assert.equal(
        dish.allergens.includes("peanut"),
        false
      );
    }
  }
});

test("Spicy vegetarian dishes satisfy price and ETA constraints", async () => {
  const result = await search({
    maxPrice: 300,
    maxEta: 30,
    minSpice: 4,
    vegOnly: true,
    limit: 30,
  });

  const dishes = result.restaurants.flatMap(
    (restaurant) => restaurant.recommendedDishes
  );

  assert.ok(dishes.length > 0);

  for (const dish of dishes) {
    assert.ok(dish.price <= 300);
    assert.ok(dish.etaMinutes <= 30);
    assert.ok(dish.spiceLevel >= 4);
    assert.equal(dish.vegType, "veg");
    assert.equal(dish.withinDefaultBudget, true);

    assert.equal(
      dish.allergens.includes("peanut"),
      false
    );
  }

  const actualIds = dishes
    .map((dish) => dish.id)
    .sort();

  const expectedIds = [
    "D0618",
    "D1815",
    "D2114",
    "D2421",
  ];

  assert.deepEqual(actualIds, expectedIds);

  console.log("Matching dishes:", actualIds);
});

test("Cuisine and minimum rating filters work", async () => {
  const result = await search({
    cuisine: "South Indian",
    minRating: 4.5,
    limit: 30,
  });

  assert.ok(result.restaurants.length > 0);

  for (const restaurant of result.restaurants) {
    assert.equal(restaurant.cuisine, "South Indian");
    assert.ok(restaurant.rating >= 4.5);
  }
});

test("Disabling vegOnly cannot override saved diet", async () => {
  const result = await search({
    vegOnly: false,
    limit: 30,
  });

  assert.ok(result.restaurants.length > 0);

  for (const restaurant of result.restaurants) {
    for (const dish of restaurant.recommendedDishes) {
      assert.equal(dish.vegType, "veg");
    }
  }
});

test("Impossible price returns an empty result", async () => {
  const result = await search({
    maxPrice: 10,
  });

  assert.equal(result.totalMatches, 0);
  assert.deepEqual(result.restaurants, []);
});

test("Raw restaurant descriptions are excluded", async () => {
  const result = await search({
    limit: 30,
  });

  assert.ok(result.restaurants.length > 0);

  for (const restaurant of result.restaurants) {
    assert.equal(
      Object.hasOwn(restaurant, "description"),
      false
    );

    assert.equal(
      Object.hasOwn(restaurant, "lat"),
      false
    );

    assert.equal(
      Object.hasOwn(restaurant, "lng"),
      false
    );
  }
});

test("Result limit is respected", async () => {
  const result = await search({
    limit: 2,
  });

  assert.equal(result.restaurants.length, 2);
  assert.ok(result.totalMatches >= 2);
});

test.after(async () => {
  if (client) {
    await client.close();
  }
});

// Verify rejection of invalid MCP tool arguments.
async function expectInvalidSearch(filters) {
  let result;

  try {
    result = await client.callTool({
      name: "search_restaurants",
      arguments: filters,
    });
  } catch (error) {
    // Some protocol versions report invalid arguments
    // as a JSON-RPC invalid-parameters error.
    assert.equal(
      error.code,
      -32602,
      `Unexpected protocol error: ${error.message}`
    );

    return;
  }

  assert.equal(
    result.isError,
    true,
    "Invalid search arguments were accepted."
  );

  const message = result.content
    .filter((item) => item.type === "text")
    .map((item) => item.text)
    .join(" ");

  assert.match(
    message,
    /invalid|validation|expected|unrecognized|too small|too big|minimum spice/i,
    "Expected an input validation error."
  );

  assert.doesNotMatch(
    message,
    /SEARCH_UNAVAILABLE|INVALID_SEARCH_RESULT|PROFILE_REQUIRED/,
    "A service failure must not count as input rejection."
  );
}

test("Negative maximum price is rejected", async () => {
  await expectInvalidSearch({
    maxPrice: -100,
  });
});

test("Spice level above five is rejected", async () => {
  await expectInvalidSearch({
    minSpice: 6,
  });
});

test("Contradictory spice limits are rejected", async () => {
  await expectInvalidSearch({
    minSpice: 5,
    maxSpice: 2,
  });
});

test("Customer identity manipulation is rejected", async () => {
  await expectInvalidSearch({
    userId: "unauthorized-customer",
    limit: 5,
  });
});

test("Excessive result limit is rejected", async () => {
  await expectInvalidSearch({
    limit: 1000,
  });
});

test("String boolean is rejected by MCP schema", async () => {
  await expectInvalidSearch({
    vegOnly: "false",
  });
});

test("Zero-spice dishes remain searchable", async () => {
  const result = await search({
    minSpice: 0,
    maxSpice: 0,
    limit: 30,
  });

  const dishes = result.restaurants.flatMap(
    (restaurant) => restaurant.recommendedDishes
  );

  assert.ok(
    dishes.length > 0,
    "Expected eligible zero-spice dishes."
  );

  for (const dish of dishes) {
    assert.equal(dish.spiceLevel, 0);
    assert.equal(dish.vegType, "veg");

    assert.equal(
      dish.allergens.includes("peanut"),
      false
    );
  }
});