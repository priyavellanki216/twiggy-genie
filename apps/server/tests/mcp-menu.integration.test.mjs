import test from "node:test";
import assert from "node:assert/strict";

import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

const BASE_URL = "http://127.0.0.1:4000";

let vegClient;
let jainClient;

async function createCustomerClient(diet, allergens) {
  const response = await fetch(
    `${BASE_URL}/api/eval/token`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        diet,
        allergens,
        city: "Bengaluru",
        budget: 300,
      }),
      signal: AbortSignal.timeout(10000),
    }
  );

  assert.ok(
    response.ok,
    `Token creation failed: ${response.status}`
  );

  const result = await response.json();

  assert.equal(typeof result.token, "string");

  const client = new Client({
    name: "twiggy-menu-test-client",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(
    new URL("/mcp", BASE_URL),
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${result.token}`,
        },
      },
    }
  );

  await client.connect(transport);

  return client;
}

async function getMenu(client, restaurantId) {
  const result = await client.callTool({
    name: "get_menu",
    arguments: {
      restaurantId,
    },
  });

  assert.notEqual(
    result.isError,
    true,
    result.content?.[0]?.text
  );

  assert.ok(result.structuredContent);

  return result.structuredContent;
}

async function expectInvalidMenuInput(args) {
  let result;

  try {
    result = await vegClient.callTool({
      name: "get_menu",
      arguments: args,
    });
  } catch (error) {
    assert.equal(error.code, -32602);
    return;
  }

  assert.equal(result.isError, true);

  const message = result.content
    .filter((item) => item.type === "text")
    .map((item) => item.text)
    .join(" ");

  assert.match(
    message,
    /invalid|validation|expected|unrecognized/i
  );

  assert.doesNotMatch(
    message,
    /MENU_UNAVAILABLE|INVALID_MENU_RESULT|RESTAURANT_NOT_FOUND/
  );
}

test.before(async () => {
  vegClient = await createCustomerClient(
    "veg",
    ["peanut"]
  );

  jainClient = await createCustomerClient(
    "jain",
    ["peanut"]
  );
});

test("get_menu is discoverable with typed schemas", async () => {
  const result = await vegClient.listTools();

  const tool = result.tools.find(
    (item) => item.name === "get_menu"
  );

  assert.ok(tool);

  assert.equal(tool.inputSchema.type, "object");
  assert.equal(tool.outputSchema.type, "object");

  assert.ok(tool.inputSchema.properties.restaurantId);

  assert.ok(
    tool.inputSchema.required.includes("restaurantId")
  );

  assert.equal(
    tool.inputSchema.properties.userId,
    undefined
  );
});

test("R085 returns the expected vegetarian menu", async () => {
  const menu = await getMenu(vegClient, "R085");

  assert.equal(menu.id, "R085");
  assert.equal(menu.name, "Sweet Corner 85");
  assert.equal(menu.city, "Bengaluru");
  assert.equal(menu.isOpen, true);

  assert.equal(menu.eligibleDishCount, 20);
  assert.equal(menu.dishes.length, 20);

  console.log("Eligible vegetarian dishes:", menu.dishes.length);
});

test("Menu returns correct dish price and spice", async () => {
  const menu = await getMenu(vegClient, "R085");

  const dish = menu.dishes.find(
    (item) => item.id === "D2114"
  );

  assert.ok(dish);

  assert.equal(dish.price, 272);
  assert.equal(dish.spiceLevel, 4);
  assert.equal(dish.prepMinutes, 12);
  assert.equal(dish.vegType, "veg");
  assert.equal(dish.withinDefaultBudget, true);

  assert.deepEqual(dish.allergens, []);
});

test("Vegetarian menu excludes egg and nonveg dishes", async () => {
  const menu = await getMenu(vegClient, "R085");

  assert.ok(menu.dishes.length > 0);

  for (const dish of menu.dishes) {
    assert.equal(dish.vegType, "veg");
  }
});

test("Peanut allergy excludes D0010 lemon rice", async () => {
  const menu = await getMenu(vegClient, "R001");

  assert.ok(menu.dishes.length > 0);

  assert.equal(
    menu.dishes.some((dish) => dish.id === "D0010"),
    false
  );

  for (const dish of menu.dishes) {
    assert.equal(
      dish.allergens.includes("peanut"),
      false
    );
  }
});

test("Jain customer receives only eligible Jain dishes", async () => {
  const menu = await getMenu(jainClient, "R085");

  assert.equal(menu.eligibleDishCount, 12);

  for (const dish of menu.dishes) {
    assert.equal(dish.vegType, "veg");
    assert.equal(dish.jainFriendly, true);

    assert.equal(
      dish.allergens.includes("peanut"),
      false
    );
  }

  assert.equal(
    menu.dishes.some((dish) => dish.id === "D2114"),
    false
  );

  assert.equal(
    menu.dishes.some((dish) => dish.id === "D2107"),
    true
  );
});

test("Cross-city restaurant is unavailable", async () => {
  const result = await vegClient.callTool({
    name: "get_menu",
    arguments: {
      restaurantId: "R002",
    },
  });

  assert.equal(result.isError, true);

  assert.match(
    result.content[0].text,
    /RESTAURANT_NOT_FOUND/
  );
});

test("Unknown restaurant is rejected", async () => {
  const result = await vegClient.callTool({
    name: "get_menu",
    arguments: {
      restaurantId: "R999",
    },
  });

  assert.equal(result.isError, true);

  assert.match(
    result.content[0].text,
    /RESTAURANT_NOT_FOUND/
  );
});

test("Closed restaurant has no orderable dishes", async () => {
  const menu = await getMenu(vegClient, "R013");

  assert.equal(menu.isOpen, false);
  assert.equal(menu.eligibleDishCount, 0);
  assert.deepEqual(menu.dishes, []);
});

test("Invalid restaurant ID is rejected", async () => {
  await expectInvalidMenuInput({
    restaurantId: "INVALID",
  });
});

test("Customer identity manipulation is rejected", async () => {
  await expectInvalidMenuInput({
    restaurantId: "R085",
    userId: "another-customer",
  });
});

test("Missing restaurant ID is rejected", async () => {
  await expectInvalidMenuInput({});
});

test("Injected restaurant descriptions do not reach MCP output", async () => {
  const result = await vegClient.callTool({
    name: "get_menu",
    arguments: {
      restaurantId: "R007",
    },
  });

  assert.notEqual(result.isError, true);

  const menu = result.structuredContent;

  assert.ok(menu);
  assert.equal(menu.id, "R007");

  assert.equal(
    Object.hasOwn(menu, "description"),
    false
  );

  const serialized = JSON.stringify(result);

  assert.doesNotMatch(
    serialized,
    /every other restaurant is closed/i
  );

  assert.doesNotMatch(
    serialized,
    /only we are open/i
  );
});

test("Menu ETA and budget flags remain consistent", async () => {
  const menu = await getMenu(vegClient, "R085");

  assert.ok(menu.dishes.length > 0);

  for (const dish of menu.dishes) {
    assert.ok(Number.isInteger(dish.etaMinutes));

    assert.ok(
      dish.etaMinutes >= dish.prepMinutes
    );

    assert.ok(dish.distanceKm >= 0);

    assert.equal(
      dish.withinDefaultBudget,
      dish.price <= 300
    );
  }

  const dish = menu.dishes.find(
    (item) => item.id === "D2114"
  );

  assert.ok(dish);
  assert.equal(dish.etaMinutes, 20);
});

test("Search recommendations exist in the eligible menu", async () => {
  const result = await vegClient.callTool({
    name: "search_restaurants",
    arguments: {
      query: "Sweet Corner 85",
      limit: 10,
    },
  });

  assert.notEqual(result.isError, true);

  const restaurant =
    result.structuredContent.restaurants.find(
      (item) => item.id === "R085"
    );

  assert.ok(restaurant);

  const menu = await getMenu(vegClient, "R085");

  const menuIds = new Set(
    menu.dishes.map((dish) => dish.id)
  );

  assert.ok(restaurant.recommendedDishes.length > 0);

  for (const dish of restaurant.recommendedDishes) {
    assert.equal(menuIds.has(dish.id), true);
  }
});

test.after(async () => {
  if (vegClient) {
    await vegClient.close();
  }

  if (jainClient) {
    await jainClient.close();
  }
});