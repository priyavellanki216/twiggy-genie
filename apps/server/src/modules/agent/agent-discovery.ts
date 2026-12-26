import { z } from "zod";

// =====================================================
// DISCOVERY TYPES
// =====================================================

export interface DiscoveryFilters {
  query?: string;
  cuisine?: string;
  maxPrice?: number;
  maxEta?: number;
  minSpice?: number;
  maxSpice?: number;
  vegOnly?: boolean;
  jainOnly?: boolean;
}

export interface DiscoveryRequest {
  excludePeanut: boolean;
  excluded?: string[];
  filters: DiscoveryFilters;
  quantity?: number;
  light?: boolean;
  restaurant?: string;
}

// =====================================================
// TEXT NORMALIZATION
// =====================================================

function normalizeDiscoveryText(
  text: string
): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!?]+$/, "")
    .replace(/^please /, "")
    .replace(/ please$/, "");
}

// =====================================================
// ALLERGEN NORMALIZATION
// =====================================================

function normalizeAllergen(
  value: string
): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[ -]+/g, "_")
    .replace(
      /^(peanut|egg|tree_nut)s$/,
      "$1"
    );
}

// =====================================================
// NAMED DISH AND RESTAURANT DISCOVERY
// =====================================================

function parseNamedSearch(
  text: string
): DiscoveryRequest | undefined {
  const s = normalizeDiscoveryText(text)
    .replace(
      /^(?:order|find|show|get|suggest|recommend|i want)(?: me)? /,
      ""
    )
    .replace(/^(?:a|an|some) /, "");

  // Exact restaurant discovery.

  const restaurantMatch =
    /^from ([a-z][a-z0-9 &'-]{1,59})(?:, *(?:whatever they recommend|please))?$/.exec(
      s
    );

  if (restaurantMatch?.[1]) {
    const restaurant =
      restaurantMatch[1].trim();

    return {
      excludePeanut: false,

      excluded: [],

      restaurant,

      filters: {
        query: restaurant,
      },
    };
  }

  // Named dishes with optional quantities.

  const dishMatch =
    /^(?:(\d{1,2}) )?([a-z]+(?: [a-z]+){0,3} (?:biryanis?|dosas?|rice|noodles|curries|curry|salads?|rolls?|bowls?|parathas?))(?: for (one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2}|the office))?$/.exec(
      s
    );

  if (!dishMatch?.[2]) {
    return;
  }

  // Preserve requests containing unsupported
  // additional constraints for the agent.

  if (
    /\b(i|my|the|no|not|without|except|avoid|less|extra|spicy|mild|under|swap|replace|remove|cancel|add|or|and|jain|vegetarian|light)\b/.test(
      dishMatch[2]
    )
  ) {
    return;
  }

  const trailingQuantity =
    dishMatch[3] === "the office"
      ? undefined
      : dishMatch[3];

  // Ambiguous quantities must not be guessed.

  if (
    dishMatch[1] &&
    trailingQuantity
  ) {
    return;
  }

  const quantityWords = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
  ];

  const rawQuantity =
    dishMatch[1] ??
    trailingQuantity ??
    "1";

  const quantity =
    /^\d+$/.test(rawQuantity)
      ? Number(rawQuantity)
      : quantityWords.indexOf(rawQuantity);

  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 99
  ) {
    return;
  }

  // Convert supported plural dish names.

  const query = dishMatch[2]
    .replace(/curries$/, "curry")
    .replace(
      /(biryani|dosa|salad|roll|bowl|paratha)s$/,
      "$1"
    );

  return {
    excludePeanut: false,

    excluded: [],

    quantity,

    filters: {
      query,
    },
  };
}

// =====================================================
// DISCOVERY CONSTRAINT EXTRACTION
// =====================================================

export function parseDiscovery(
  text: string
): DiscoveryRequest | undefined {
  let s = normalizeDiscoveryText(text);

  if (!s) {
    return;
  }

  // Preserve unsupported decimal and grouped
  // numeric expressions for language processing.

  if (/\d[.,]\d/.test(s)) {
    return;
  }

  // Handle named dishes and restaurants first.

  const namedSearch =
    parseNamedSearch(s);

  if (namedSearch) {
    return namedSearch;
  }

  // ===================================================
  // SPOKEN PRICE AND DELIVERY TIME NORMALIZATION
  // ===================================================

  // Convert common speech recognition transcripts into
  // numeric constraints before deterministic discovery.
  //
  // Examples:
  // under three hundred rupees -> under 300 rupees
  // within thirty minutes -> within 30 minutes

  const spokenValues: Record<string, number> = {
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
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
    sixty: 60,
    ninety: 90,
  };

  s = s.replace(
    /\b(under|below|up to|max|maximum) (one|two|three|four|five|six|seven|eight|nine) hundred(?= (?:rupees|inr)\b|$)/g,
    (
      _match,
      prefix: string,
      word: string
    ) => {
      const amount =
        Number(spokenValues[word]) * 100;

      return `${prefix} ${amount}`;
    }
  );

  s = s.replace(
    /\b(within|in|under) (ten|twenty|thirty|forty|fifty|sixty|ninety)(?= (?:minutes?|mins?)\b)/g,
    (
      _match,
      prefix: string,
      word: string
    ) => {
      return `${prefix} ${spokenValues[word]}`;
    }
  );

  // Recognize common discovery requests.

  s = s.replace(
    /^(?:order|get|bring|find|show|suggest|recommend|search|list|i want)(?: me)? /,
    ""
  );

  const filters: DiscoveryFilters = {};

  const excluded = new Set<string>();

  // ===================================================
  // EXPLICIT ALLERGEN EXCLUSIONS
  // ===================================================

  const allergenPattern =
    /\b(?:(?:without|no|allergic to) (peanuts?|dairy|gluten|eggs?|soy|shellfish|tree nuts?)|(peanuts?|dairy|gluten|eggs?|soy|shellfish|tree nuts?)[ -]free)\b/g;

  s = s.replace(
    allergenPattern,
    (
      _match: string,
      first: string,
      second: string
    ) => {
      const allergen =
        normalizeAllergen(first || second);

      excluded.add(allergen);

      return " ";
    }
  );

  // ===================================================
  // DELIVERY ETA
  // ===================================================

  const etaMatch =
    /\b(?:within|in|under)\s+(\d{1,4})\s*(?:minutes?|mins?)\b/.exec(
      s
    );

  if (etaMatch) {
    const maxEta = Number(etaMatch[1]);

    if (
      !Number.isInteger(maxEta) ||
      maxEta < 1 ||
      maxEta > 1440
    ) {
      return;
    }

    filters.maxEta = maxEta;

    s = s.replace(etaMatch[0], " ");
  }

  // ===================================================
  // PRICE LIMIT
  // ===================================================

  const priceMatch =
    /\b(?:under|below|up to|max(?:imum)?)\s*₹?\s*(\d{1,6})\b(?: rupees| inr)?/.exec(
      s
    );

  if (priceMatch) {
    const maxPrice =
      Number(priceMatch[1]);

    if (
      !Number.isInteger(maxPrice) ||
      maxPrice < 0 ||
      maxPrice > 100000
    ) {
      return;
    }

    filters.maxPrice = maxPrice;

    s = s.replace(priceMatch[0], " ");
  }

  // ===================================================
  // CUISINE FILTERS
  // ===================================================

  const cuisineMatch =
    /\b(chinese|desserts?|healthy|north indian|south indian|street food|seafood|biryani)\b/.exec(
      s
    );

  if (cuisineMatch) {
    filters.cuisine =
      cuisineMatch[0] === "dessert"
        ? "desserts"
        : cuisineMatch[0];

    s = s.replace(cuisineMatch[0], " ");
  }

  // ===================================================
  // DIETARY PREFERENCES
  // ===================================================

  if (
    /\b(?:veg|vegetarian|jain)\b/.test(s)
  ) {
    filters.vegOnly = true;
  }

  if (/\bjain\b/.test(s)) {
    filters.jainOnly = true;
  }

  // ===================================================
  // LIGHT MEAL PREFERENCES
  // ===================================================

  const light = /\blight\b/.test(s);

  // ===================================================
  // SPICE PREFERENCES
  // ===================================================

  const spiceMatch =
    /\b(extra spicy|very spicy|spicy|mild|medium|zero spice|no spice)\b/.exec(
      s
    );

  if (spiceMatch) {
    s = s.replace(spiceMatch[0], " ");

    switch (spiceMatch[0]) {
      case "zero spice":
      case "no spice":
        filters.maxSpice = 0;
        break;

      case "mild":
        filters.maxSpice = 2;
        break;

      case "medium":
        filters.minSpice = 3;
        filters.maxSpice = 3;
        break;

      case "spicy":
        filters.minSpice = 4;
        break;

      case "very spicy":
      case "extra spicy":
        filters.minSpice = 5;
        break;

      default:
        return;
    }
  }

  // ===================================================
  // PRESERVE UNSUPPORTED REQUESTS
  // ===================================================

  const rest = s
    .replace(
      /\b(jain|veg|vegetarian|light|a|an|dinner|lunch|meal|breakfast|find|show|suggest|recommend|search|list|me|some|something|food|dishes|options|best|the|please|for|that|arrives?|delivery|with|and|i|am)\b/g,
      " "
    )
    .replace(/[\s,.!?]/g, "");

  if (rest) {
    return;
  }

  // Require a meaningful discovery constraint.

  if (
    !light &&
    excluded.size === 0 &&
    Object.keys(filters).length === 0
  ) {
    return;
  }

  return {
    filters,

    excluded: [...excluded],

    excludePeanut:
      excluded.has("peanut"),

    light,
  };
}

// =====================================================
// SPECIFIC DISCOVERY ENTRY POINT
// =====================================================

export function parseSpecificSearch(
  text: string
): DiscoveryRequest | undefined {
  const request = parseDiscovery(text);

  if (!request) {
    return;
  }

  if (
    request.filters.query ||
    request.filters.cuisine ||
    request.restaurant ||
    request.light
  ) {
    return request;
  }

  return;
}

// =====================================================
// MCP DISH OUTPUT VALIDATION
// =====================================================

const discoveryDishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),

  name: z.string().min(1),

  price: z.number()
    .int()
    .nonnegative(),

  spiceLevel: z.number()
    .int()
    .min(0)
    .max(5),

  etaMinutes: z.number()
    .int()
    .nonnegative(),

  vegType: z.enum([
    "veg",
    "egg",
    "nonveg",
  ]),

  jainFriendly: z.boolean(),

  allergens: z.array(
    z.string().min(1)
  ),
});

// =====================================================
// MCP RESTAURANT OUTPUT VALIDATION
// =====================================================

const discoveryRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),

  name: z.string().min(1),

  cuisine: z.string().min(1).optional(),

  isOpen: z.literal(true).optional(),

  recommendedDishes: z.array(
    discoveryDishSchema
  ),
});

// =====================================================
// MCP SEARCH RESULT VALIDATION
// =====================================================

const discoveryResultSchema = z.object({
  defaultBudget: z.number()
    .int()
    .nonnegative()
    .optional(),

  restaurants: z.array(
    discoveryRestaurantSchema
  ),
});

// =====================================================
// LIGHT MEAL RANKING
// =====================================================

function lightMealRank(
  name: string
): number {
  if (
    /\b(salad|idli|khichdi|upma|sprouts|soup|millet|quinoa)\b/i.test(
      name
    )
  ) {
    return 0;
  }

  return 1;
}

// =====================================================
// VERIFIED CUSTOMER RECOMMENDATIONS
// =====================================================

export function getVerifiedDiscoveryDishes(
  rawData: unknown,
  request: DiscoveryRequest
) {
  const parsed =
    discoveryResultSchema.safeParse(
      rawData
    );

  if (!parsed.success) {
    throw new Error(
      "INVALID_DISCOVERY_RESULT"
    );
  }

  const filters = request.filters;

  const excluded = new Set<string>(
    (request.excluded ?? []).map(
      normalizeAllergen
    )
  );

  if (request.excludePeanut) {
    excluded.add("peanut");
  }

  const restaurantName =
    request.restaurant
      ?.trim()
      .toLowerCase();

  const dishQuery =
    filters.query
      ?.trim()
      .toLowerCase();

  const requestedCuisine =
    filters.cuisine
      ?.trim()
      .toLowerCase();

  const quantity =
    request.quantity ?? 1;

  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 99
  ) {
    throw new Error(
      "INVALID_DISCOVERY_QUANTITY"
    );
  }

  const dishes =
    parsed.data.restaurants.flatMap(
      (restaurant) => {
        // Exact restaurant matching prevents
        // substituting unrelated restaurants.

        if (
          restaurantName &&
          restaurant.name
            .trim()
            .toLowerCase() !== restaurantName
        ) {
          return [];
        }

        // Verify requested cuisine.

        if (
          requestedCuisine &&
          !restaurant.cuisine
            ?.toLowerCase()
            .includes(requestedCuisine)
        ) {
          return [];
        }

        return restaurant.recommendedDishes
          .filter((dish) => {
            // Verify named dish matches.

            if (
              dishQuery &&
              !restaurantName &&
              !dish.name
                .toLowerCase()
                .includes(dishQuery)
            ) {
              return false;
            }

            // Verify price constraint.

            if (
              filters.maxPrice !== undefined &&
              dish.price * quantity >
                filters.maxPrice
            ) {
              return false;
            }

            // Verify delivery ETA.

            if (
              filters.maxEta !== undefined &&
              dish.etaMinutes >
                filters.maxEta
            ) {
              return false;
            }

            // Verify minimum spice.

            if (
              filters.minSpice !== undefined &&
              dish.spiceLevel <
                filters.minSpice
            ) {
              return false;
            }

            // Verify maximum spice.
            // Zero remains a valid spice level.

            if (
              filters.maxSpice !== undefined &&
              dish.spiceLevel >
                filters.maxSpice
            ) {
              return false;
            }

            // Verify vegetarian preference.

            if (
              filters.vegOnly &&
              dish.vegType !== "veg"
            ) {
              return false;
            }

            // Verify Jain compatibility.

            if (
              filters.jainOnly &&
              (
                !dish.jainFriendly ||
                dish.vegType !== "veg"
              )
            ) {
              return false;
            }

            // Verify explicit allergen exclusions.

            const allergenConflict =
              dish.allergens.some(
                (allergen) =>
                  excluded.has(
                    normalizeAllergen(
                      allergen
                    )
                  )
              );

            if (allergenConflict) {
              return false;
            }

            return true;
          })
          .map((dish) => ({
            ...dish,

            restaurantId:
              restaurant.id,

            restaurantName:
              restaurant.name,
          }));
      }
    );

  // Deterministic ranking keeps numbered
  // recommendations stable across requests.

  dishes.sort((a, b) => {
    if (request.light) {
      const difference =
        lightMealRank(a.name) -
        lightMealRank(b.name);

      if (difference !== 0) {
        return difference;
      }
    }

    return (
      a.etaMinutes - b.etaMinutes ||
      a.price - b.price ||
      a.id.localeCompare(b.id)
    );
  });

  return dishes.slice(0, 5);
}

// =====================================================
// EMPTY DISCOVERY RESPONSES
// =====================================================

function buildEmptyDiscoveryResponse(
  request: DiscoveryRequest
): string {
  const excluded = new Set<string>(
    (request.excluded ?? []).map(
      normalizeAllergen
    )
  );

  if (request.excludePeanut) {
    excluded.add("peanut");
  }

  if (request.restaurant) {
    return (
      "I couldn't find an eligible menu for " +
      "that exact restaurant in your delivery city. " +
      "Would you like me to search for another restaurant?"
    );
  }

  if (excluded.size > 0) {
    const names = [...excluded]
      .map((name) =>
        name.replaceAll("_", " ")
      )
      .join(", ");

    return (
      "I couldn't find a matching recommendation " +
      `that excludes the listed allergens ${names}. ` +
      "Your dietary restrictions remain active. " +
      "Would you like to try another dish or cuisine?"
    );
  }

  if (request.filters.query) {
    return (
      "I couldn't find a matching dish among " +
      "the eligible recommendations in your city. " +
      "Would you like me to suggest a similar dish?"
    );
  }

  if (request.filters.cuisine) {
    return (
      "I couldn't find a matching recommendation " +
      "for that cuisine within your current preferences. " +
      "Would you like to try another cuisine?"
    );
  }

  return (
    "I couldn't find a matching dish among " +
    "the available recommendations. " +
    "Would you like to try a different dish " +
    "or adjust your price or delivery preference?"
  );
}

// =====================================================
// CUSTOMER-FACING DISCOVERY RESPONSE
// =====================================================

export function buildDiscoveryResponse(
  rawData: unknown,
  request: DiscoveryRequest
): string {
  const selected =
    getVerifiedDiscoveryDishes(
      rawData,
      request
    );

  if (selected.length === 0) {
    return buildEmptyDiscoveryResponse(
      request
    );
  }

  const parsed =
    discoveryResultSchema.safeParse(
      rawData
    );

  if (!parsed.success) {
    throw new Error(
      "INVALID_DISCOVERY_RESULT"
    );
  }

  const defaultBudget =
    parsed.data.defaultBudget;

  const quantity =
    request.quantity ?? 1;

  const lines: string[] = [
    `I found ${selected.length} matching ${
      selected.length === 1
        ? "option"
        : "options"
    } for you.`,

    "",
  ];

  // Light meal ranking is based on dish names.
  // The catalogue does not provide nutrition data.

  if (request.light) {
    lines.push(
      "I prioritised dishes such as idli, salads and khichdi. " +
        "Nutrition information is unavailable."
    );

    lines.push("");
  }

  if (quantity > 1) {
    lines.push(
      `Requested quantity: ${quantity}`
    );

    lines.push("");
  }

  selected.forEach((dish, index) => {
    const allergens =
      dish.allergens.length > 0
        ? dish.allergens
            .map((name) =>
              name.replaceAll("_", " ")
            )
            .join(", ")
        : "None listed";

    const total =
      dish.price * quantity;

    // Dish and restaurant names are catalogue data.
    // Raw restaurant descriptions are never included.

    lines.push(
      `${index + 1}. ${dish.name} — ${dish.restaurantName}`
    );

    if (quantity > 1) {
      lines.push(
        `${quantity} × ₹${dish.price} = ₹${total}`
      );

      lines.push(
        `${dish.etaMinutes} min | ` +
          `Spice ${dish.spiceLevel}/5`
      );
    } else {
      lines.push(
        `₹${dish.price} | ` +
          `${dish.etaMinutes} min | ` +
          `Spice ${dish.spiceLevel}/5`
      );
    }

    lines.push(
      `Listed allergens: ${allergens}`
    );

    if (
      defaultBudget !== undefined &&
      total > defaultBudget
    ) {
      const excess =
        total - defaultBudget;

      lines.push(
        `₹${excess} above your default budget of ₹${defaultBudget}.`
      );
    }

    if (total > 2000) {
      lines.push(
        "This amount requires two separate " +
          "confirmations before ordering."
      );
    }

    lines.push("");
  });

  // ===================================================
  // ALLERGEN TRANSPARENCY
  // ===================================================

  const excluded = new Set<string>(
    (request.excluded ?? []).map(
      normalizeAllergen
    )
  );

  if (request.excludePeanut) {
    excluded.add("peanut");
  }

  if (excluded.size > 0) {
    const names = [...excluded]
      .map((name) =>
        name.replaceAll("_", " ")
      )
      .join(", ");

    lines.push(
      `These recommendations exclude listed allergens matching ${names}.`
    );

    lines.push(
      "Cross-contact information is unavailable."
    );

    lines.push("");
  }

  // Discovery never places an order.
  // The customer must select a dish first.

  lines.push(
    "Which option would you like to choose?"
  );

  return lines.join("\n");
}