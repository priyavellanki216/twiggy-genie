// =====================================================
// TWIGGY GENIE — TIME-AWARE FOOD RECOMMENDATIONS
// =====================================================

// All supported delivery cities use Indian Standard Time.
//
// Recommendations are search requests. Actual availability,
// eligibility and pricing are determined by the existing
// authenticated commerce backend.

export type MealPeriod =
  | "breakfast"
  | "lunch"
  | "snacks"
  | "dinner"
  | "late-night";

export interface MealSuggestion {
  title: string;
  description: string;
  message: string;
}

export interface MealExperience {
  period: MealPeriod;
  greeting: string;
  label: string;
  subtitle: string;
  suggestions: readonly MealSuggestion[];
}

// =====================================================
// INDIAN STANDARD TIME
// =====================================================

const indianHourFormatter =
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hourCycle: "h23",
  });

const indianTimeFormatter =
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

export function getIndianHour(
  date: Date = new Date()
): number {
  return Number(
    indianHourFormatter.format(date)
  );
}

export function formatIndianTime(
  date: Date = new Date()
): string {
  return indianTimeFormatter.format(date);
}

// =====================================================
// MEAL PERIOD CLASSIFICATION
// =====================================================

export function getMealPeriod(
  date: Date = new Date()
): MealPeriod {
  const hour = getIndianHour(date);

  if (hour >= 5 && hour < 11) {
    return "breakfast";
  }

  if (hour >= 11 && hour < 16) {
    return "lunch";
  }

  if (hour >= 16 && hour < 19) {
    return "snacks";
  }

  if (hour >= 19 && hour < 23) {
    return "dinner";
  }

  return "late-night";
}

// =====================================================
// BREAKFAST
// =====================================================

const breakfast: MealExperience = {
  period: "breakfast",

  greeting: "Good morning",

  label: "Breakfast time",

  subtitle:
    "Start your morning with something delicious. " +
    "I'll look for dishes that fit your preferences.",

  suggestions: [
    {
      title: "Light breakfast",

      description:
        "Explore lighter options under ₹250",

      message:
        "Find light breakfast under 250 rupees.",
    },
    {
      title: "South Indian breakfast",

      description:
        "Explore South Indian favourites",

      message:
        "Find South Indian breakfast.",
    },
  ],
};

// =====================================================
// LUNCH
// =====================================================

const lunch: MealExperience = {
  period: "lunch",

  greeting: "Good afternoon",

  label: "Lunch time",

  subtitle:
    "Ready for a lunch break? " +
    "Let's find something tasty that fits your day.",

  suggestions: [
    {
      title: "Lunch under ₹300",

      description:
        "Find lunch arriving within 35 minutes",

      message:
        "Find lunch under 300 rupees within 35 minutes.",
    },
    {
      title: "Healthy lunch",

      description:
        "Explore the healthy cuisine category",

      message:
        "Find healthy lunch.",
    },
  ],
};

// =====================================================
// EVENING SNACKS
// =====================================================

const snacks: MealExperience = {
  period: "snacks",

  greeting: "Good evening",

  label: "Evening snack time",

  subtitle:
    "Feeling hungry between meals? " +
    "Let's explore a few quick bites.",

  suggestions: [
    {
      title: "Quick bites",

      description:
        "Under ₹180, within 35 minutes",

      message:
        "Find food under 180 rupees within 35 minutes.",
    },
    {
      title: "Street food",

      description:
        "Discover local street food favourites",

      message:
        "Find street food.",
    },
  ],
};

// =====================================================
// DINNER
// =====================================================

const dinner: MealExperience = {
  period: "dinner",

  greeting: "Good evening",

  label: "Dinner time",

  subtitle:
    "What's on your mind for dinner? " +
    "I'll help you find something delicious.",

  suggestions: [
    {
      title: "Dinner under ₹400",

      description:
        "Explore dinner options within ₹400",

      message:
        "Find dinner under 400 rupees.",
    },
    {
      title: "North Indian dinner",

      description:
        "Explore North Indian favourites",

      message:
        "Find North Indian dinner.",
    },
  ],
};

// =====================================================
// LATE NIGHT
// =====================================================

const lateNight: MealExperience = {
  period: "late-night",

  greeting: "Still hungry",

  label: "Late-night cravings",

  subtitle:
    "Looking for something to eat tonight? " +
    "Let's check what's available.",

  suggestions: [
    {
      title: "Mild late-night meal",

      description:
        "Mild food arriving within 35 minutes",

      message:
        "Find mild food within 35 minutes.",
    },
    {
      title: "Something sweet",

      description:
        "Explore desserts under ₹250",

      message:
        "Find desserts under 250 rupees.",
    },
  ],
};

// =====================================================
// PUBLIC RECOMMENDATION FUNCTION
// =====================================================

export function getMealExperience(
  date: Date = new Date()
): MealExperience {
  const period = getMealPeriod(date);

  switch (period) {
    case "breakfast":
      return breakfast;

    case "lunch":
      return lunch;

    case "snacks":
      return snacks;

    case "dinner":
      return dinner;

    case "late-night":
      return lateNight;
  }
}