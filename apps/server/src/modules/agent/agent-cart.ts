import {
  getCustomerPreferences,
  parsePreferenceIntent,
} from "./agent-preferences.js";

import {
  getAgentConfig,
} from "./agent.config.js";

import { randomUUID } from "node:crypto";

import { z } from "zod";

import {
  createAgentContext,
} from "./agent-context.js";

import {
  executeReadOnlyAgentTool,
  executeAgentCartOperation,
} from "./agent-mcp.client.js";

import {
  validateAgentCartOperation,
} from "./agent-commerce.js";

import {
  parseDiscovery,
  buildDiscoveryResponse,
  getVerifiedDiscoveryDishes,
} from "./agent-discovery.js";

import type {
  AgentMessage,
  AgentToolResult,
} from "./agent.types.js";

import type {
  AgentToolName,
} from "./agent.config.js";

// =====================================================
// CART RESPONSE VALIDATION
// =====================================================

const cartSnapshotSchema = z.object({
  items: z.array(
    z.object({
      dishId: z.string().regex(/^D\d{4}$/),

      name: z.string().min(1),

      restaurantId: z.string().regex(/^R\d{3}$/),

      spiceLevel: z.number().int().min(0).max(5),

      allergens: z.array(z.string()),

      quantity: z.number().int().positive(),

      unitPrice: z.number().int().nonnegative(),

      subtotal: z.number().int().nonnegative(),
    })
  ),

  totalAmount: z.number().int().nonnegative(),

  totalQuantity: z.number().int().nonnegative(),

  defaultBudget: z.number().int().nonnegative(),

  overBudget: z.boolean(),

  budgetExcess: z.number().int().nonnegative(),

  requiresDoubleApproval: z.boolean(),
});

type CartSnapshot = z.infer<
  typeof cartSnapshotSchema
>;

// =====================================================
// ELIGIBLE REPLACEMENT MENU
// =====================================================

const replacementMenuSchema = z.object({
  dishes: z.array(
    z.object({
      id: z.string().regex(/^D\d{4}$/),

      name: z.string().min(1),

      price: z.number().int().nonnegative(),

      spiceLevel: z.number()
        .int()
        .min(0)
        .max(5),

      allergens: z.array(z.string()),

      vegType: z.string().min(1),

      etaMinutes: z.number()
        .int()
        .nonnegative(),
    })
  ),
});

// =====================================================
// DISH NAME COMPARISON
// =====================================================

function dishKeywords(
  name: string
): string[] {
  const ignored = new Set([
    "regular",
    "special",
    "large",
    "small",
    "combo",
    "medium",
    "the",
    "and",
  ]);

  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(
      (word) =>
        word.length >= 2 &&
        !ignored.has(word)
    );
}

function dishSimilarity(
  original: string,
  candidate: string
): number {
  const originalWords = new Set(
    dishKeywords(original)
  );

  const candidateWords = new Set(
    dishKeywords(candidate)
  );

  let score = 0;

  for (const word of originalWords) {
    if (candidateWords.has(word)) {
      score++;
    }
  }

  return score;
}

// =====================================================
// CUSTOMER CART INTENTS
// =====================================================

type CartIntent =
  | {
      action: "USUAL";

      add: boolean;
    }
  | {
      action: "ADD_OPTION";
      option: number;
    }
  | {
      action: "UPDATE";
      quantity: number;
    }
  | {
      action: "LESS_SPICY";
      dishName?: string;
    }
  | {
      action: "REMOVE";
    }
  | {
      action: "CLEAR";
    }
  | {
      action: "VIEW";
    };

// =====================================================
// EXECUTION TRACE
// =====================================================

export interface CartActionTrace {
  toolName: AgentToolName;

  success: boolean;

  latencyMs: number;

  errorCode?: string;
}

// =====================================================
// CART EXECUTION OPTIONS
// =====================================================

export interface AgentCartOptions {
  token: string;

  conversationId: string;

  message: string;

  history: AgentMessage[];

  signal?: AbortSignal;

  onToolStart?: (
    name: AgentToolName
  ) => void;

  onToolComplete?: (
    trace: CartActionTrace
  ) => void;
}

// =====================================================
// CART RESPONSE
// =====================================================

export interface AgentCartResponse {
  message: string;

  status:
    | "COMPLETED"
    | "CLARIFICATION_REQUIRED"
    | "ERROR"
    | "OUTCOME_UNCERTAIN";

  trace: CartActionTrace[];
}

// =====================================================
// QUANTITY INTERPRETATION
// =====================================================

const quantityWords: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function parseQuantity(
  text: string
): number | undefined {
  if (/^\d{1,3}$/.test(text)) {
    return Number(text);
  }

  return Object.prototype.hasOwnProperty.call(
    quantityWords,
    text
  )
    ? quantityWords[text]
    : undefined;
}

// =====================================================
// EXPLICIT CUSTOMER INTENT RECOGNITION
// =====================================================

export function parseCartIntent(
  message: string
): CartIntent | undefined {
  const text = message
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/^please\s+/, "")
    .replace(/\s+please$/, "")
    .replace(/\s+/g, " ");

  // ===================================================
  // LESS-SPICY REPLACEMENT
  // ===================================================


    // ===================================================
  // PAST ORDER PREFERENCES
  // ===================================================

  const preference =
    parsePreferenceIntent(text);

  if (preference) {
    return {
      action: "USUAL",

      add: preference === "ADD_USUAL",
    };
  }
  const lessSpicy = text.match(
    /^(?:swap|replace) (?:the |my )?(.{1,80}?) (?:for|with) (?:something|a dish|an option)(?: that is)? (?:less spicy|milder)$/
  );

  if (lessSpicy?.[1]) {
    const target = lessSpicy[1].trim();

    if (
      target === "it" ||
      target === "this" ||
      target === "that"
    ) {
      return {
        action: "LESS_SPICY",
      };
    }

    return {
      action: "LESS_SPICY",

      dishName: target,
    };
  }

  if (
    /^(?:make it less spicy|make it milder|swap it for something less spicy|replace it with something milder|give me something less spicy instead)$/.test(
      text
    )
  ) {
    return {
      action: "LESS_SPICY",
    };
  }

  // ===================================================
  // ADD A NUMBERED RECOMMENDATION
  // ===================================================

  // Support spoken recommendation numbers.
  // Examples:
  // Add option one
  // Add option two to my cart
  // Select option number three

  const spokenOption = text.match(
    /^(?:add|choose|select|take) (?:the )?(?:option|item|number) (?:number )?([a-z]+)(?: to (?:my |the )?cart)?$/
  );

  if (spokenOption?.[1]) {
    const option = parseQuantity(
      spokenOption[1]
    );

    if (option !== undefined) {
      return {
        action: "ADD_OPTION",
        option,
      };
    }
  }

  const addOption = text.match(
    /^(?:add|choose|select|take) (?:the )?(?:option|item|number) ?#?(\d{1,2})(?: to (?:my |the )?cart)?$/
  );

  if (addOption?.[1]) {
    return {
      action: "ADD_OPTION",

      option: Number(addOption[1]),
    };
  }

  // ===================================================
  // ADD USING ORDINAL WORDS
  // ===================================================

  const ordinal = text.match(
    /^(?:add|choose|select|take) (?:the )?(first|second|third|fourth|fifth)(?: one| option| item)?(?: to (?:my |the )?cart)?$/
  );

  if (ordinal?.[1]) {
    const ordinals: Record<string, number> = {
      first: 1,
      second: 2,
      third: 3,
      fourth: 4,
      fifth: 5,
    };

    const option = ordinals[ordinal[1]];

    if (option !== undefined) {
      return {
        action: "ADD_OPTION",
        option,
      };
    }
  }

  // ===================================================
  // QUANTITY UPDATE
  // ===================================================

  const update = text.match(
    /^(?:make it|make that|change it to|set quantity to|change quantity to) (\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)$/
  );

  if (update?.[1]) {
    const quantity = parseQuantity(
      update[1]
    );

    if (quantity !== undefined) {
      return {
        action: "UPDATE",
        quantity,
      };
    }
  }

  // ===================================================
  // REMOVE ITEM
  // ===================================================

  if (
    /^(remove it|remove that|remove this item|delete it)$/.test(
      text
    )
  ) {
    return {
      action: "REMOVE",
    };
  }

  // ===================================================
  // CLEAR CART
  // ===================================================

  if (
    /^(clear|empty) (?:my |the )?cart$/.test(
      text
    )
  ) {
    return {
      action: "CLEAR",
    };
  }

  // ===================================================
  // VIEW CART
  // ===================================================

  if (
    /^(?:show|view|check|open) (?:me )?(?:my |the )?cart$/.test(
      text
    ) ||
    /^(?:what is|what's) in my cart$/.test(
      text
    )
  ) {
    return {
      action: "VIEW",
    };
  }

  return undefined;
}

// =====================================================
// CUSTOMER-FACING CART SUMMARY
// =====================================================

function formatCart(
  cart: CartSnapshot,
  heading: string
): string {
  if (cart.items.length === 0) {
    return "Your cart is empty.";
  }

  const lines: string[] = [
    heading,
    "",
  ];

  cart.items.forEach((item, index) => {
    lines.push(
      `${index + 1}. ${item.name} × ${item.quantity}`
    );

    lines.push(
      `₹${item.unitPrice} each | ₹${item.subtotal}`
    );
  });

  lines.push("");

  lines.push(
    `Cart total: ₹${cart.totalAmount}`
  );

  lines.push(
    `Total quantity: ${cart.totalQuantity}`
  );

  if (cart.overBudget) {
    lines.push(
      `This exceeds your ₹${cart.defaultBudget} ` +
      `budget by ₹${cart.budgetExcess}.`
    );
  }

  if (cart.requiresDoubleApproval) {
    lines.push(
      "This order exceeds ₹2,000 and will require " +
      "two separate approvals before placement."
    );
  }

  return lines.join("\n");
}

// =====================================================
// MULTI-TURN CART EXECUTION
// =====================================================

export async function handleAgentCart(
  options: AgentCartOptions
): Promise<AgentCartResponse | undefined> {
  const intent = parseCartIntent(
    options.message
  );

  if (!intent) {
    return undefined;
  }

  const trace: CartActionTrace[] = [];

  const reply = (
    message: string,
    status: AgentCartResponse["status"] =
      "COMPLETED"
  ): AgentCartResponse => ({
    message,

    status,

    trace: [...trace],
  });

    // Verify the authenticated customer and conversation.
  const cartContext = await createAgentContext(
    options.token,
    options.conversationId
  );

  // ===================================================
  // CONTROLLED TOOL EXECUTION
  // ===================================================

  async function runTool(
    toolName: AgentToolName,
    operation: () => Promise<AgentToolResult>
  ): Promise<AgentToolResult> {
    if (options.signal?.aborted) {
      throw new Error(
        "AGENT_REQUEST_CANCELLED"
      );
    }

    options.onToolStart?.(toolName);

    const started = performance.now();

    const result = await operation();

    const entry: CartActionTrace = {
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

    return result;
  }

  // ===================================================
  // AUTHORIZED CART MUTATIONS
  // ===================================================

  async function mutate(
    input: unknown,
    heading: string
  ): Promise<AgentCartResponse> {
    const operation =
      validateAgentCartOperation(input);

    // Authorize only the specific customer operation.
    const context = await createAgentContext(
      options.token,
      options.conversationId,
      operation
    );

    let result: AgentToolResult;

    try {
      result = await runTool(
        "add_to_cart",

        () =>
          executeAgentCartOperation(
            context.executionContext,
            operation
          )
      );
    } catch {
      return reply(
        "I couldn't verify the cart update. " +
        "Please check your cart before retrying.",
        "OUTCOME_UNCERTAIN"
      );
    }

    if (!result.success) {
      return reply(
        result.error.message,
        "ERROR"
      );
    }

    const validated =
      cartSnapshotSchema.safeParse(
        result.data
      );

    if (!validated.success) {
      return reply(
        "I couldn't verify the updated cart. " +
        "Please check your cart before retrying.",
        "OUTCOME_UNCERTAIN"
      );
    }

    return reply(
      formatCart(
        validated.data,
        heading
      )
    );
  }

  // ===================================================
  // SELECT FROM PREVIOUS VERIFIED RECOMMENDATIONS
  // ===================================================

    // ===================================================
  // G2 — PAST ORDER PREFERENCE MEMORY
  // ===================================================

  if (intent.action === "USUAL") {
    const preferences =
      await getCustomerPreferences(
        cartContext.identity.userId
      );

    if (preferences.favourites.length === 0) {
      return reply(
        "I don't have a delivered order to learn " +
          "your preferences from yet. " +
          "What would you like to eat?",
        "CLARIFICATION_REQUIRED"
      );
    }

    const menus = new Map<
      string,
      z.infer<
        typeof replacementMenuSchema
      >["dishes"]
    >();

    const menuLimit = Math.min(
      3,
      getAgentConfig().maxToolCalls
    );

    for (
      const favourite of preferences.favourites
    ) {
      const restaurantId =
        favourite.restaurantId;

      if (!menus.has(restaurantId)) {
        if (menus.size >= menuLimit) {
          continue;
        }

        // Revalidate the current restaurant menu
        // through the same authenticated MCP tool.

        const menu = await runTool(
          "get_menu",

          () =>
            executeReadOnlyAgentTool(
              options.token,
              {
                id: randomUUID(),

                name: "get_menu",

                arguments: {
                  restaurantId,
                },
              }
            )
        );

        if (!menu.success) {
          menus.set(restaurantId, []);
          continue;
        }

        const validated =
          replacementMenuSchema.safeParse(
            menu.data
          );

        if (!validated.success) {
          menus.set(restaurantId, []);
          continue;
        }

        menus.set(
          restaurantId,
          validated.data.dishes
        );
      }

      const dish = menus
        .get(restaurantId)
        ?.find(
          (item) =>
            item.id === favourite.dishId
        );

      if (!dish) {
        continue;
      }

      const allergens =
        dish.allergens.length > 0
          ? dish.allergens
              .map((item) =>
                item.replaceAll("_", " ")
              )
              .join(", ")
          : "None listed";

      const recommendation = [
        "Your usual favourite",

        "",

        `${dish.name} — ${favourite.restaurantName}`,

        `Ordered ${favourite.orderCount} time(s) ` +
          `in your last ${preferences.deliveredOrders} ` +
          "delivered order(s).",

        "",

        `Current price: ₹${dish.price}`,

        `Spice level: ${dish.spiceLevel}/5`,

        `Estimated delivery: ${dish.etaMinutes} minutes`,

        `Listed allergens: ${allergens}`,

        "",

        "Cross-contact information is unavailable.",

        "",

        'Would you like one portion? ' +
          'Reply "Add my usual" to add it to your cart.',
      ].join("\n");

      // Recommendations never modify the cart.

      if (!intent.add) {
        return reply(recommendation);
      }

      // A separate customer action is required.
      // Reject stale or changed recommendations.

      const previousAssistant =
        options.history.at(-1);

      if (
        previousAssistant?.role !== "assistant" ||
        previousAssistant.content.trim() !==
          recommendation.trim()
      ) {
        return reply(
          recommendation,
          "CLARIFICATION_REQUIRED"
        );
      }

      // Reuse existing authorised cart mutation.

      return mutate(
        {
          action: "ADD",

          dishId: dish.id,

          quantity: 1,
        },

        `Added one ${dish.name} from ` +
          `${favourite.restaurantName} to your cart.`
      );
    }

    return reply(
      "I couldn't verify an eligible favourite " +
        "on the current menus. " +
        "Would you like fresh recommendations?",
      "CLARIFICATION_REQUIRED"
    );
  }

  if (intent.action === "ADD_OPTION") {
    const previousAssistant =
      options.history.at(-1);

    const previousCustomer =
      options.history.at(-2);

    if (
      previousAssistant?.role !== "assistant" ||
      previousCustomer?.role !== "user"
    ) {
      return reply(
        "Which dish would you like me to add?",
        "CLARIFICATION_REQUIRED"
      );
    }

    const discovery = parseDiscovery(
      previousCustomer.content
    );

    if (!discovery) {
      return reply(
        "Please tell me the dish name or ask " +
        "me to show the options again.",
        "CLARIFICATION_REQUIRED"
      );
    }

    const search = await runTool(
      "search_restaurants",

      () =>
        executeReadOnlyAgentTool(
          options.token,
          {
            id: randomUUID(),

            name: "search_restaurants",

            arguments: {
              ...discovery.filters,

              limit: 30,
            },
          }
        )
    );

    if (!search.success) {
      return reply(
        search.error.message,
        "ERROR"
      );
    }

    const refreshedResponse =
      buildDiscoveryResponse(
        search.data,
        discovery
      );

    // Prevent selection from stale recommendations.
    if (
      refreshedResponse.trim() !==
      previousAssistant.content.trim()
    ) {
      return reply(
        "The available recommendations have changed. " +
        "Would you like me to search again?",
        "CLARIFICATION_REQUIRED"
      );
    }

    const choices =
      getVerifiedDiscoveryDishes(
        search.data,
        discovery
      );

    if (choices.length === 0) {
      return reply(
        "There are no matching dishes available. " +
        "Would you like to search again?",
        "CLARIFICATION_REQUIRED"
      );
    }

    const selected =
      choices[intent.option - 1];

    if (!selected) {
      return reply(
        `Please choose an option between 1 and ${choices.length}.`,
        "CLARIFICATION_REQUIRED"
      );
    }

    // Preserve the quantity requested during discovery.
    const requestedQuantity =
      discovery.quantity ?? 1;

    if (
      !Number.isInteger(requestedQuantity) ||
      requestedQuantity < 1 ||
      requestedQuantity > 99
    ) {
      return reply(
        "Please specify a valid quantity between 1 and 99.",
        "CLARIFICATION_REQUIRED"
      );
    }

    const additionMessage =
      requestedQuantity === 1
        ? `Added ${selected.name} to your cart.`
        : `Added ${requestedQuantity} portions of ${selected.name} to your cart.`;

    return mutate(
      {
        action: "ADD",

        dishId: selected.id,

        quantity: requestedQuantity,
      },

      additionMessage
    );
  }

  // ===================================================
  // RETRIEVE CURRENT CART
  // ===================================================

  const currentCart = await runTool(
    "view_cart",

    () =>
      executeReadOnlyAgentTool(
        options.token,
        {
          id: randomUUID(),

          name: "view_cart",

          arguments: {},
        }
      )
  );

  if (!currentCart.success) {
    return reply(
      currentCart.error.message,
      "ERROR"
    );
  }

  const parsedCart =
    cartSnapshotSchema.safeParse(
      currentCart.data
    );

  if (!parsedCart.success) {
    return reply(
      "I couldn't verify your current cart.",
      "ERROR"
    );
  }

  const cart = parsedCart.data;

  // ===================================================
  // VIEW CART
  // ===================================================

  if (intent.action === "VIEW") {
    return reply(
      formatCart(
        cart,
        "Here is your current cart."
      )
    );
  }

     // ===================================================
  // EMPTY CART AND AMBIGUOUS QUANTITY REQUESTS
  // ===================================================

  if (cart.items.length === 0) {
    // A quantity change requires an identified dish.
    // Ask one clarifying question when no dish exists.

    if (intent.action === "UPDATE") {
      if (
        !Number.isInteger(intent.quantity) ||
        intent.quantity < 1 ||
        intent.quantity > 100
      ) {
        return reply(
          "Please choose a quantity between 1 and 100.",
          "CLARIFICATION_REQUIRED"
        );
      }

      const quantity = intent.quantity;

      const portionLabel =
        quantity === 1
          ? "portion"
          : "portions";

      return reply(
        `Your cart is empty. Which dish would you like ` +
          `${quantity} ${portionLabel} of?`,
        "CLARIFICATION_REQUIRED"
      );
    }

    return reply(
      "Your cart is empty."
    );
  }

  // ===================================================
  // EXPLICIT CART CLEARING
  // ===================================================

  if (intent.action === "CLEAR") {
    return mutate(
      {
        action: "CLEAR",
      },

      "Your cart has been cleared."
    );
  }

  // ===================================================
  // LESS-SPICY DISH REPLACEMENT
  // ===================================================

  if (intent.action === "LESS_SPICY") {
    const requestedWords = intent.dishName
      ? dishKeywords(intent.dishName)
      : [];

    if (
      intent.dishName &&
      requestedWords.length === 0
    ) {
      return reply(
        "Which dish would you like me to replace?",
        "CLARIFICATION_REQUIRED"
      );
    }

    // Identify the requested cart item.
    const matchingItems = intent.dishName
      ? cart.items.filter((item) => {
          const words = new Set(
            dishKeywords(item.name)
          );

          return requestedWords.every(
            (word) => words.has(word)
          );
        })
      : cart.items;

    if (matchingItems.length === 0) {
      return reply(
        "I couldn't identify that dish in your cart. " +
        "Which item would you like to replace?",
        "CLARIFICATION_REQUIRED"
      );
    }

    if (matchingItems.length > 1) {
      return reply(
        "Which item in your cart should I replace " +
        "with a less spicy alternative?",
        "CLARIFICATION_REQUIRED"
      );
    }

    const original = matchingItems[0];

    if (!original) {
      return reply(
        "Which dish would you like me to replace?",
        "CLARIFICATION_REQUIRED"
      );
    }

    if (original.spiceLevel === 0) {
      return reply(
        `${original.name} already has the lowest ` +
        "spice level. Would you like another dish?",
        "CLARIFICATION_REQUIRED"
      );
    }

    // Retrieve eligible dishes from the same restaurant.
    const menu = await runTool(
      "get_menu",

      () =>
        executeReadOnlyAgentTool(
          options.token,
          {
            id: randomUUID(),

            name: "get_menu",

            arguments: {
              restaurantId:
                original.restaurantId,
            },
          }
        )
    );

    if (!menu.success) {
      return reply(
        menu.error.message,
        "ERROR"
      );
    }

    const validatedMenu =
      replacementMenuSchema.safeParse(
        menu.data
      );

    if (!validatedMenu.success) {
      return reply(
        "I couldn't verify the restaurant menu.",
        "ERROR"
      );
    }

    // Verify the original dish is still eligible.
    const originalMenuItem =
      validatedMenu.data.dishes.find(
        (dish) =>
          dish.id === original.dishId
      );

    if (!originalMenuItem) {
      return reply(
        "The original dish is no longer available " +
        "in your eligible menu. Would you like to " +
        "choose another dish?",
        "CLARIFICATION_REQUIRED"
      );
    }

    // =================================================
    // FILTER ELIGIBLE REPLACEMENTS
    // =================================================

    const candidates =
      validatedMenu.data.dishes
        .filter((dish) => {
          // Exclude the original dish.
          if (
            dish.id === original.dishId
          ) {
            return false;
          }

          // Replacement must be genuinely less spicy.
          if (
            dish.spiceLevel >= original.spiceLevel
          ) {
            return false;
          }

          // Prevent an unexpected price increase.
          if (
            dish.price > original.unitPrice
          ) {
            return false;
          }

          // Preserve the original dietary category.
          if (
            dish.vegType !==
            originalMenuItem.vegType
          ) {
            return false;
          }

          // Avoid introducing new listed allergens.
          if (
            dish.allergens.some(
              (allergen) =>
                !original.allergens.includes(
                  allergen
                )
            )
          ) {
            return false;
          }

          // Avoid merging with an existing cart item.
          if (
            cart.items.some(
              (item) =>
                item.dishId === dish.id
            )
          ) {
            return false;
          }

          return true;
        })
        .map((dish) => ({
          ...dish,

          similarity: dishSimilarity(
            original.name,
            dish.name
          ),
        }))
        .sort(
          (a, b) =>
            b.similarity - a.similarity ||
            a.price - b.price ||
            a.etaMinutes - b.etaMinutes ||
            a.spiceLevel - b.spiceLevel ||
            a.id.localeCompare(b.id)
        );

    const replacement = candidates[0];

    if (!replacement) {
      return reply(
        "I couldn't find a suitable less spicy " +
        "alternative at the same or lower price. " +
        "Would you like to see other eligible dishes?",
        "CLARIFICATION_REQUIRED"
      );
    }

    // Ask before switching to an unrelated dish.
    if (replacement.similarity === 0) {
      return reply(
        `I found ${replacement.name} at ` +
        `₹${replacement.price}, with spice level ` +
        `${replacement.spiceLevel}/5. ` +
        "Would you like to consider this alternative?",
        "CLARIFICATION_REQUIRED"
      );
    }

    // Execute the existing transactional replacement.
    return mutate(
      {
        action: "REPLACE",

        dishId: original.dishId,

        newDishId: replacement.id,
      },

      `Replaced ${original.name} with ` +
      `${replacement.name}. ` +
      `Spice level changed from ` +
      `${original.spiceLevel}/5 to ` +
      `${replacement.spiceLevel}/5.`
    );
  }

  // ===================================================
  // AMBIGUOUS CART ITEM PROTECTION
  // ===================================================

  if (cart.items.length !== 1) {
    return reply(
      "Which dish in your cart would you like to change?",
      "CLARIFICATION_REQUIRED"
    );
  }

  const item = cart.items[0];

  if (!item) {
    return reply(
      "Your cart is empty."
    );
  }

  // ===================================================
  // QUANTITY CHANGE
  // ===================================================

  if (intent.action === "UPDATE") {
    if (
      intent.quantity < 1 ||
      intent.quantity > 100
    ) {
      return reply(
        "Please choose a quantity between 1 and 100.",
        "CLARIFICATION_REQUIRED"
      );
    }

    if (item.quantity === intent.quantity) {
      return reply(
        formatCart(
          cart,
          "Your cart already has that quantity."
        )
      );
    }

    return mutate(
      {
        action: "UPDATE",

        dishId: item.dishId,

        quantity: intent.quantity,
      },

      `Updated ${item.name} to ${intent.quantity}.`
    );
  }

  // ===================================================
  // REMOVE SINGLE IDENTIFIED ITEM
  // ===================================================

  if (intent.action === "REMOVE") {
    return mutate(
      {
        action: "REMOVE",

        dishId: item.dishId,
      },

      `Removed ${item.name} from your cart.`
    );
  }

  return undefined;
}
