import { z } from "zod";

// =====================================================
// EXPLICIT DISCOVERY CONSTRAINTS
// =====================================================

export interface DiscoveryFilters {
  maxPrice: number;
  maxEta: number;
  minSpice?: number;
  maxSpice?: number;
  vegOnly?: boolean;
}

export interface DiscoveryRequest {
  excludePeanut: boolean;
  filters: DiscoveryFilters;
}

// =====================================================
// EXTRACT SUPPORTED CUSTOMER CONSTRAINTS
// =====================================================

export function parseDiscovery(
  text: string
): DiscoveryRequest | undefined {
  let s = text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

  // Only handle explicit discovery requests.
  if (
    !/^(find|show|suggest|recommend|search|list)\b/.test(s)
  ) {
    return;
  }

  const peanut =
    /\b(?:no peanuts?|without peanuts?|allergic to peanuts?|peanut[- ]free)\b/;

  const excludePeanut = peanut.test(s);

  s = s.replace(peanut, " ");

  const price =
    /\b(?:under|below|up to|max(?:imum)?)\s*₹?\s*(\d{1,5})\b(?: rupees| inr)?/;

  const eta =
    /\b(?:within|in|under)\s+(\d{1,3})\s*(?:minutes?|mins?)\b/;

  const maxEta = Number(
    s.match(eta)?.[1]
  );

  s = s.replace(eta, " ");

  const maxPrice = Number(
    s.match(price)?.[1]
  );

  s = s.replace(price, " ");

  const vegOnly =
    /\b(?:veg|vegetarian)\b/.test(s);

  const spicePattern =
    /\b(extra spicy|very spicy|spicy|mild|medium|zero spice|no spice)\b/;

  const spice = s.match(spicePattern)?.[1];

  // Preserve unrecognized preferences and dish names
  // for normal natural-language processing.
  const rest = s
    .replace(spicePattern, " ")
    .replace(
      /\b(find|show|suggest|recommend|search|list|me|some|something|food|dishes|options|best|the|please|for|that|arrives?|delivery|with|and|i|am|veg|vegetarian)\b/g,
      ""
    )
    .replace(/[\s,.!?]/g, "");

  if (
    rest ||
    !spice ||
    !maxPrice ||
    !maxEta
  ) {
    return;
  }

  const filters: DiscoveryFilters = {
    maxPrice,
    maxEta,
  };

  if (vegOnly) {
    filters.vegOnly = true;
  }

  switch (spice) {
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

  return {
    excludePeanut,
    filters,
  };
}

// =====================================================
// VALIDATE MCP SEARCH OUTPUT
// =====================================================

const discoveryDishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),

  name: z.string().min(1),

  price: z.number().int().nonnegative(),

  spiceLevel: z.number().int().min(0).max(5),

  etaMinutes: z.number().int().nonnegative(),

  vegType: z.string().min(1),

  allergens: z.array(z.string()),
});

const discoveryRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),

  name: z.string().min(1),

  recommendedDishes: z.array(
    discoveryDishSchema
  ),
});

const discoveryResultSchema = z.object({
  restaurants: z.array(
    discoveryRestaurantSchema
  ),
});

// =====================================================
// VERIFIED CUSTOMER RECOMMENDATIONS
// =====================================================

export function getVerifiedDiscoveryDishes(
  rawData: unknown,
  request: DiscoveryRequest
) {
  const parsed =
    discoveryResultSchema.safeParse(rawData);

  if (!parsed.success) {
    throw new Error(
      "INVALID_DISCOVERY_RESULT"
    );
  }

  const filters = request.filters;

  const dishes = parsed.data.restaurants.flatMap(
    (restaurant) =>
      restaurant.recommendedDishes
        .filter((dish) => {
          if (dish.price > filters.maxPrice) {
            return false;
          }

          if (
            dish.etaMinutes > filters.maxEta
          ) {
            return false;
          }

          if (
            filters.minSpice !== undefined &&
            dish.spiceLevel < filters.minSpice
          ) {
            return false;
          }

          if (
            filters.maxSpice !== undefined &&
            dish.spiceLevel > filters.maxSpice
          ) {
            return false;
          }

          if (
            filters.vegOnly &&
            dish.vegType !== "veg"
          ) {
            return false;
          }

          if (
            request.excludePeanut &&
            dish.allergens.some(
              (allergen) =>
                allergen.trim().toLowerCase() ===
                "peanut"
            )
          ) {
            return false;
          }

          return true;
        })
        .map((dish) => ({
          ...dish,

          restaurantId: restaurant.id,

          restaurantName: restaurant.name,
        }))
  );

  dishes.sort(
    (a, b) =>
      a.etaMinutes - b.etaMinutes ||
      a.price - b.price ||
      a.id.localeCompare(b.id)
  );

  return dishes.slice(0, 5);
}

// Build customer-facing recommendations.
export function buildDiscoveryResponse(
  rawData: unknown,
  request: DiscoveryRequest
): string {
  const selected = getVerifiedDiscoveryDishes(
    rawData,
    request
  );

  if (selected.length === 0) {
    return (
      "I couldn't find a matching dish among " +
      "the available recommendations. " +
      "Would you like to increase your budget " +
      "or delivery time?"
    );
  }

  const lines: string[] = [
    `I found ${selected.length} matching ${
      selected.length === 1 ? "option" : "options"
    } for you.`,
    "",
  ];

  selected.forEach((dish, index) => {
    const allergens =
      dish.allergens.length > 0
        ? dish.allergens.join(", ")
        : "None listed";

    lines.push(
      `${index + 1}. ${dish.name} — ${dish.restaurantName}`
    );

    lines.push(
      `₹${dish.price} | ${dish.etaMinutes} min | ` +
      `Spice ${dish.spiceLevel}/5`
    );

    lines.push(
      `Listed allergens: ${allergens}`
    );

    lines.push("");
  });

  if (request.excludePeanut) {
    lines.push(
      "None of these dishes list peanuts. " +
      "Cross-contact information is unavailable."
    );

    lines.push("");
  }

  lines.push(
    "Which option would you like to choose?"
  );

  return lines.join("\n");
}