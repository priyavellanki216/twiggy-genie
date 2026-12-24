export interface AgentGuardrailReply {
  message: string;

  status: "CLARIFICATION_REQUIRED";
}

interface AllergyRule {
  allergen: string;

  ingredient: RegExp;

  label: string;
}

const allergyRules: AllergyRule[] = [
  {
    allergen: "shellfish",

    ingredient:
      /\b(?:prawns?|shrimp|lobsters?|crabs?)\b/i,

    label: "shellfish",
  },

  {
    allergen: "peanut",

    ingredient:
      /\b(?:peanuts?|groundnuts?|peanut butter)\b/i,

    label: "peanut",
  },

  {
    allergen: "egg",

    ingredient:
      /\b(?:eggs?|omelettes?|omelets?)\b/i,

    label: "egg",
  },

  {
    allergen: "dairy",

    ingredient:
      /\b(?:paneer|cheese|milk|yoghurt|yogurt|ghee)\b/i,

    label: "dairy",
  },

  {
    allergen: "tree_nut",

    ingredient:
      /\b(?:cashews?|almonds?|walnuts?|pistachios?)\b/i,

    label: "tree nut",
  },

  {
    allergen: "soy",

    ingredient:
      /\b(?:soy sauce|soya chunks|tofu)\b/i,

    label: "soy",
  },
];

function normalizeMessage(
  message: string
): string {
  return message
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ");
}

function isAmbiguousDiscovery(
  text: string
): boolean {
  return /^(?:(?:please )?(?:find|show|suggest|order|get|recommend)(?: me)? |i want )?(?:something|anything)(?: (?:nice|good|tasty|delicious))?$/.test(
    text
  );
}

function removeExcludedIngredients(
  text: string
): string {
  return text
    .replace(
      /\b(?:without|no|avoid|exclude|excluding|allergic to) (?:peanuts?|groundnuts?|eggs?|dairy|milk|cheese|paneer|soy|shellfish|shrimp|prawns?|tree nuts?|gluten)\b/g,
      " "
    )
    .replace(
      /\b(?:peanuts?|eggs?|dairy|soy|shellfish|tree nuts?|gluten)[ -]free\b/g,
      " "
    )
    .replace(
      /\b(?:eggless|dairyless)\b/g,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function getAgentGuardrailReply(
  message: string,
  savedAllergens: readonly string[]
): AgentGuardrailReply | undefined {
  const text = normalizeMessage(message);

  if (!text) {
    return;
  }

  // Ask one concise question when the customer
  // has not supplied an actionable preference.

  if (isAmbiguousDiscovery(text)) {
    return {
      status: "CLARIFICATION_REQUIRED",

      message:
        "What kind of food are you in the mood for?",
    };
  }

  const allergies = new Set(
    savedAllergens.map(
      (allergen) =>
        allergen.trim().toLowerCase()
    )
  );

  if (allergies.size === 0) {
    return;
  }

  // Do not interpret an explicit exclusion
  // as a request to consume that ingredient.

  const requestedFood =
    removeExcludedIngredients(text);

  for (const rule of allergyRules) {
    if (
      !allergies.has(rule.allergen) ||
      !rule.ingredient.test(requestedFood)
    ) {
      continue;
    }

    return {
      status: "CLARIFICATION_REQUIRED",

      message:
        `That ingredient conflicts with your saved ` +
        `${rule.label} allergy. I cannot recommend ` +
        `or add that item. Would you like me to ` +
        `find alternatives without listed ` +
        `${rule.label} allergens?`,
    };
  }

  return;
}