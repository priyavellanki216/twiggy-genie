// =====================================================
// TWIGGY GENIE — HINGLISH COMMAND INTERPRETATION
// =====================================================

// Translate supported Roman-script Hinglish commands
// into existing Genie commands.
//
// Unrecognised requests are preserved.
// All commerce operations continue through the existing
// authenticated backend and MCP tools.

// =====================================================
// EXACT COMMANDS
// =====================================================

const commands = new Map<string, string>([
  // Food discovery

  [
    "mujhe kuch spicy khana chahiye",
    "Find spicy food",
  ],
  [
    "mujhe kuch teekha khana chahiye",
    "Find spicy food",
  ],
  [
    "mujhe kuch tikha khana chahiye",
    "Find spicy food",
  ],
  [
    "kuch spicy dikhao",
    "Find spicy food",
  ],
  [
    "mujhe veg khana chahiye",
    "Find vegetarian food",
  ],
  [
    "veg khana dikhao",
    "Find vegetarian food",
  ],
  [
    "vegetarian khana dikhao",
    "Find vegetarian food",
  ],
  [
    "jain khana dikhao",
    "Find Jain food",
  ],
  [
    "mujhe jain khana chahiye",
    "Find Jain food",
  ],
  [
    "mujhe halka khana chahiye",
    "Find light food",
  ],
  [
    "kuch halka dikhao",
    "Find light food",
  ],
  [
    "mujhe halka jain lunch chahiye",
    "Find light Jain lunch",
  ],

  // Ambiguous requests

  [
    "kuch accha dikhao",
    "Something nice",
  ],
  [
    "kuch achha dikhao",
    "Something nice",
  ],
  [
    "kuch acha khana chahiye",
    "Something nice",
  ],
  [
    "kuch bhi dikhao",
    "Something nice",
  ],

  // Cart viewing

  [
    "mera cart dikhao",
    "Show my cart",
  ],
  [
    "cart dikhao",
    "Show my cart",
  ],
  [
    "mera cart batao",
    "Show my cart",
  ],
  [
    "cart mein kya hai",
    "Show my cart",
  ],
  [
    "cart me kya hai",
    "Show my cart",
  ],
  [
    "mera bill dikhao",
    "Show my cart",
  ],

  // Quantity editing

  [
    "isko do kar do",
    "Make it two",
  ],
  [
    "isko 2 kar do",
    "Make it two",
  ],
  [
    "do kar do",
    "Make it two",
  ],
  [
    "quantity do kar do",
    "Make it two",
  ],
  [
    "quantity 2 kar do",
    "Make it two",
  ],
  [
    "isko ek kar do",
    "Make it one",
  ],
  [
    "isko teen kar do",
    "Make it three",
  ],

  // Less-spicy replacement

  [
    "thoda kam spicy chahiye",
    "Make it less spicy",
  ],
  [
    "kam spicy chahiye",
    "Make it less spicy",
  ],
  [
    "isko kam spicy kar do",
    "Make it less spicy",
  ],
  [
    "paneer kam spicy chahiye",
    "Swap the paneer for something less spicy",
  ],
  [
    "paneer ko kam spicy kar do",
    "Swap the paneer for something less spicy",
  ],

  // Preference memory

  [
    "mera usual dikhao",
    "Show my usual",
  ],
  [
    "mera favourite dikhao",
    "Show my usual",
  ],
  [
    "mera usual kya hai",
    "What is my usual?",
  ],
  [
    "mera usual add karo",
    "Add my usual",
  ],

  // Checkout preview

  [
    "checkout karo",
    "Checkout",
  ],
  [
    "order ka preview dikhao",
    "Preview my order",
  ],
  [
    "order review karo",
    "Review my order",
  ],

  // Explicit rejection

  [
    "nahi",
    "No",
  ],
  [
    "nahin",
    "No",
  ],

  // Tracking

  [
    "mera order track karo",
    "Track my latest order",
  ],
  [
    "mera order kahan hai",
    "Track my latest order",
  ],
  [
    "mera order kaha hai",
    "Track my latest order",
  ],
  [
    "order status dikhao",
    "Track my latest order",
  ],
]);

// =====================================================
// OPTION NUMBER DICTIONARY
// =====================================================

const optionNumbers = new Map<string, number>([
  ["pehla", 1],
  ["pehlaa", 1],
  ["pahla", 1],
  ["pehli", 1],
  ["dusra", 2],
  ["doosra", 2],
  ["dusri", 2],
  ["teesra", 3],
  ["tisra", 3],
  ["chautha", 4],
  ["paanchva", 5],
  ["panchva", 5],
]);

// =====================================================
// QUANTITY DICTIONARY
// =====================================================

const quantityNumbers = new Map<string, number>([
  ["ek", 1],
  ["do", 2],
  ["teen", 3],
  ["char", 4],
  ["chaar", 4],
  ["paanch", 5],
  ["panch", 5],
  ["chhe", 6],
  ["saat", 7],
  ["aath", 8],
  ["nau", 9],
  ["das", 10],
]);

// =====================================================
// PRICE DICTIONARY
// =====================================================

const priceNumbers = new Map<string, number>([
  ["ek sau", 100],
  ["do sau", 200],
  ["teen sau", 300],
  ["char sau", 400],
  ["chaar sau", 400],
  ["paanch sau", 500],
  ["panch sau", 500],
  ["chhe sau", 600],
  ["saat sau", 700],
  ["aath sau", 800],
  ["nau sau", 900],
  ["ek hazaar", 1000],
  ["do hazaar", 2000],
]);

// =====================================================
// TEXT NORMALIZATION
// =====================================================

function normalizeText(
  input: string
): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

// =====================================================
// OPTION SELECTION
// =====================================================

function interpretOption(
  text: string
): string | undefined {
  const match = text.match(
    /^(pehla|pehlaa|pahla|pehli|dusra|doosra|dusri|teesra|tisra|chautha|paanchva|panchva|[1-9]) option (?:cart (?:me|mein) )?add karo$/
  );

  if (match?.[1]) {
    const number =
      optionNumbers.get(match[1]) ??
      Number(match[1]);

    if (
      Number.isInteger(number) &&
      number >= 1 &&
      number <= 9
    ) {
      return `Add option ${number}`;
    }
  }

  const numberedOption = text.match(
    /^option (?:number )?([1-9]|ek|do|teen|char|chaar|paanch|panch) (?:cart (?:me|mein) )?add karo$/
  );

  if (numberedOption?.[1]) {
    const number =
      quantityNumbers.get(
        numberedOption[1]
      ) ?? Number(numberedOption[1]);

    if (
      Number.isInteger(number) &&
      number >= 1 &&
      number <= 9
    ) {
      return `Add option ${number}`;
    }
  }

  return undefined;
}

// =====================================================
// QUANTITY EDITING
// =====================================================

function interpretQuantity(
  text: string
): string | undefined {
  const match = text.match(
    /^(?:isko|quantity) (ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|nau|das|[1-9]\d?) kar do$/
  );

  if (!match?.[1]) {
    return undefined;
  }

  const quantity =
    quantityNumbers.get(match[1]) ??
    Number(match[1]);

  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 99
  ) {
    return undefined;
  }

  return `Make it ${quantity}`;
}

// =====================================================
// DELIVERY TIME
// =====================================================

function interpretDelivery(
  text: string
): string | undefined {
  const match = text.match(
    /^([1-9]\d{0,2}) minutes? (?:me|mein) delivery chahiye$/
  );

  if (!match?.[1]) {
    return undefined;
  }

  return `Find food within ${match[1]} minutes`;
}

// =====================================================
// PRICE, DIET, SPICE AND ALLERGEN DISCOVERY
// =====================================================

function interpretDiscovery(
  text: string
): string | undefined {
  let normalized = text
    .toLowerCase()
    .trim()
    .replace(/[,;।]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // ===================================================
  // HINDI PRICE INTERPRETATION
  // ===================================================

  for (const [words, amount] of priceNumbers) {
    const prefix = `mujhe ${words} `;

    if (normalized.startsWith(prefix)) {
      normalized =
        `mujhe ${amount} ` +
        normalized.slice(prefix.length);

      break;
    }

    if (normalized.startsWith(`${words} `)) {
      normalized =
        `${amount} ` +
        normalized.slice(words.length + 1);

      break;
    }
  }

  // ===================================================
  // EXPLICIT PEANUT EXCLUSION
  // ===================================================

  const exclusionPattern =
    /\b(?:bina (?:peanuts?|moongfali|mungfali) ke|(?:peanuts?|moongfali|mungfali) ke bina|(?:peanuts?|moongfali|mungfali) (?:nahi|nahin) chahiye|without peanuts?|no peanuts?|peanut[ -]free)\b/g;

  const exclusions =
    normalized.match(exclusionPattern) ?? [];

  const excludePeanut =
    exclusions.length > 0;

  if (excludePeanut) {
    normalized = normalized
      .replace(exclusionPattern, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Preserve conflicting or unsupported requests.
  // Never silently discard an additional ingredient
  // or allergy instruction.

  if (
    /\b(?:peanuts?|moongfali|mungfali|groundnuts?)\b/.test(
      normalized
    )
  ) {
    return undefined;
  }

  // ===================================================
  // DELIVERY TIME INTERPRETATION
  // ===================================================

  const deliveryPattern =
    /\b([1-9]\d{0,2}) (?:minutes?|mins?) (?:me|mein|mai|main)(?: delivery)?\b/;

  const delivery =
    normalized.match(deliveryPattern);

  let minutes: string | undefined;

  if (delivery?.[1]) {
    minutes = delivery[1];

    normalized = normalized
      .replace(deliveryPattern, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // ===================================================
  // PRICE INTERPRETATION
  // ===================================================

  const pricePattern =
    /(?:^|\s)₹?\s*([1-9]\d{0,4})(?: rupees| rupaye| rs)? ke (?:andar|under)\b/;

  const priceMatch =
    normalized.match(pricePattern);

  let price: string | undefined;

  if (priceMatch?.[1]) {
    price = priceMatch[1];

    normalized = normalized
      .replace(pricePattern, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // ===================================================
  // SUPPORTED FOOD DISCOVERY PHRASES
  // ===================================================

  const foodMatch = normalized.match(
    /^(?:mujhe )?(?:kuch )?(?:(spicy|teekha|tikha|mild|halka) )?(?:(veg|vegetarian|jain) )?(?:khana|khaana|food)(?: dikhao| chahiye| batao| suggest karo)?$/
  );

  if (!foodMatch) {
    return undefined;
  }

  const spice = foodMatch[1];
  const diet = foodMatch[2];

  // Avoid translating an unconstrained request
  // into an invented customer preference.

  if (
    !price &&
    !minutes &&
    !spice &&
    !diet &&
    !excludePeanut
  ) {
    return undefined;
  }

  const parts: string[] = ["Find"];

  // ===================================================
  // SPICE AND LIGHT FOOD
  // ===================================================

  if (
    spice === "spicy" ||
    spice === "teekha" ||
    spice === "tikha"
  ) {
    parts.push("spicy");
  }

  if (spice === "mild") {
    parts.push("mild");
  }

  if (spice === "halka") {
    parts.push("light");
  }

  // ===================================================
  // DIET
  // ===================================================

  if (diet === "jain") {
    parts.push("Jain");
  } else if (
    diet === "veg" ||
    diet === "vegetarian"
  ) {
    parts.push("vegetarian");
  }

  parts.push("food");

  // ===================================================
  // BUDGET
  // ===================================================

  if (price) {
    parts.push(
      `under ${price} rupees`
    );
  }

  // ===================================================
  // DELIVERY
  // ===================================================

  if (minutes) {
    parts.push(
      `within ${minutes} minutes`
    );
  }

  // ===================================================
  // ALLERGEN EXCLUSION
  // ===================================================

  if (excludePeanut) {
    parts.push("without peanuts");
  }

  return parts.join(" ");
}

// =====================================================
// PUBLIC HINGLISH INTERPRETER
// =====================================================

export function interpretHinglish(
  input: string
): string {
  const text = normalizeText(input);

  if (!text) {
    return input;
  }

  const directCommand =
    commands.get(text);

  if (directCommand) {
    return directCommand;
  }

  const option =
    interpretOption(text);

  if (option) {
    return option;
  }

  const quantity =
    interpretQuantity(text);

  if (quantity) {
    return quantity;
  }

  const delivery =
    interpretDelivery(text);

  if (delivery) {
    return delivery;
  }

  const discovery =
    interpretDiscovery(text);

  if (discovery) {
    return discovery;
  }

  // Preserve unsupported messages exactly as entered.
  // Do not guess quantities, remove restrictions or
  // automatically approve food orders.

  return input;
}