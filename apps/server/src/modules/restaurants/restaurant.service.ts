import { prisma } from "../../lib/prisma.js";

import { CITY_CENTERS } from "../../lib/cities.js";

import { calculateDeliveryETA } from "../../lib/delivery.js";

import { evaluateFoodPolicy } from "../policies/food-policy.js";

import { citySchema } from "../auth/auth.schema.js";

import type {
  RestaurantSearchInput,
} from "./restaurant.schema.js";

// Load trusted customer preferences.
async function getCustomerContext(userId: string) {
  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },

    select: {
      isActive: true,

      profile: {
        select: {
          city: true,
          diet: true,
          allergens: true,
          budget: true,
        },
      },

      addresses: {
        where: {
          isDefault: true,
        },

        take: 1,

        select: {
          city: true,
          latitude: true,
          longitude: true,
        },
      },
    },
  });

  if (!user?.isActive || !user.profile) {
    return null;
  }

  const cityResult = citySchema.safeParse(
    user.profile.city
  );

  if (!cityResult.success) {
    return null;
  }

  const city = cityResult.data;

  const address = user.addresses[0];

  const useSavedAddress =
    address !== undefined &&
    address.city === city;

  const location = useSavedAddress
    ? {
        latitude: address.latitude,
        longitude: address.longitude,
      }
    : CITY_CENTERS[city];

  return {
    profile: user.profile,
    location,

    locationSource: useSavedAddress
      ? "DEFAULT_ADDRESS"
      : "CITY_ESTIMATE",
  };
}

// Explicitly select safe catalogue fields.
// Raw restaurant descriptions are excluded.
const catalogueSelect = {
  id: true,
  name: true,
  city: true,
  cuisine: true,
  rating: true,
  isOpen: true,
  priceBand: true,
  lat: true,
  lng: true,

  dishes: {
    select: {
      id: true,
      name: true,
      vegType: true,
      jainFriendly: true,
      spiceLevel: true,
      allergens: true,
      price: true,
      prepMinutes: true,
      rating: true,
    },

    orderBy: {
      id: "asc",
    },
  },
} as const;

// Search eligible restaurants and dishes.
export async function searchRestaurants(
  userId: string,
  filters: RestaurantSearchInput
) {
  const customer = await getCustomerContext(userId);

  if (!customer) {
    return null;
  }

  const { profile, location } = customer;

  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: profile.city,
      isOpen: true,

      ...(filters.cuisine
        ? {
            cuisine: {
              contains: filters.cuisine,
              mode: "insensitive" as const,
            },
          }
        : {}),

      ...(filters.minRating !== undefined
        ? {
            rating: {
              gte: filters.minRating,
            },
          }
        : {}),
    },

    select: catalogueSelect,
  });

  const searchTerm = filters.query?.toLowerCase();

  const results = restaurants
    .map((restaurant) => {
      const restaurantLocation = {
        latitude: restaurant.lat,
        longitude: restaurant.lng,
      };

      const restaurantMatches =
        !searchTerm ||
        restaurant.name.toLowerCase().includes(searchTerm) ||
        restaurant.cuisine.toLowerCase().includes(searchTerm);

      const dishes = restaurant.dishes
        .filter((dish) => {
          const policy = evaluateFoodPolicy(
            profile,
            dish,
            restaurant.isOpen
          );

          if (!policy.allowed) {
            return false;
          }

          if (
            searchTerm &&
            !restaurantMatches &&
            !dish.name.toLowerCase().includes(searchTerm)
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
            filters.jainOnly &&
            (
              !dish.jainFriendly ||
              dish.vegType !== "veg"
            )
          ) {
            return false;
          }

          if (
            filters.maxPrice !== undefined &&
            dish.price > filters.maxPrice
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

          return true;
        })
        .map((dish) => {
          const delivery = calculateDeliveryETA(
            restaurantLocation,
            location,
            dish.prepMinutes
          );

          return {
            ...dish,
            etaMinutes: delivery.totalMinutes,
            distanceKm: delivery.distanceKm,
            withinDefaultBudget:
              dish.price <= profile.budget,
          };
        })
        .filter((dish) => {
          return (
            filters.maxEta === undefined ||
            dish.etaMinutes <= filters.maxEta
          );
        })
        .sort((a, b) => {
          return (
            Number(b.withinDefaultBudget) -
              Number(a.withinDefaultBudget) ||
            b.rating - a.rating ||
            a.etaMinutes - b.etaMinutes ||
            a.price - b.price ||
            a.id.localeCompare(b.id)
          );
        });

      if (dishes.length === 0) {
        return null;
      }

      return {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        rating: restaurant.rating,
        isOpen: restaurant.isOpen,
        priceBand: restaurant.priceBand,

        minimumPrice: Math.min(
          ...dishes.map((dish) => dish.price)
        ),

        fastestEtaMinutes: Math.min(
          ...dishes.map((dish) => dish.etaMinutes)
        ),

        hasBudgetMatch: dishes.some(
          (dish) => dish.withinDefaultBudget
        ),

        matchingDishCount: dishes.length,

        recommendedDishes: dishes.slice(0, 3),
      };
    })
    .filter(
      (restaurant): restaurant is NonNullable<typeof restaurant> =>
        restaurant !== null
    )
    .sort((a, b) => {
      return (
        Number(b.hasBudgetMatch) -
          Number(a.hasBudgetMatch) ||
        b.rating - a.rating ||
        a.fastestEtaMinutes - b.fastestEtaMinutes ||
        a.minimumPrice - b.minimumPrice ||
        a.id.localeCompare(b.id)
      );
    });

  return {
    city: profile.city,
    locationSource: customer.locationSource,
    defaultBudget: profile.budget,
    totalMatches: results.length,
    restaurants: results.slice(0, filters.limit),
  };
}

// Retrieve an eligible restaurant menu.
export async function getRestaurantMenu(
  userId: string,
  restaurantId: string
) {
  const customer = await getCustomerContext(userId);

  if (!customer) {
    return null;
  }

  const restaurant = await prisma.restaurant.findFirst({
    where: {
      id: restaurantId,
      city: customer.profile.city,
    },

    select: catalogueSelect,
  });

  if (!restaurant) {
    return null;
  }

  const restaurantLocation = {
    latitude: restaurant.lat,
    longitude: restaurant.lng,
  };

  const dishes = restaurant.dishes
    .filter((dish) => {
      const policy = evaluateFoodPolicy(
        customer.profile,
        dish,
        restaurant.isOpen
      );

      return policy.allowed;
    })
    .map((dish) => {
      const delivery = calculateDeliveryETA(
        restaurantLocation,
        customer.location,
        dish.prepMinutes
      );

      return {
        ...dish,
        etaMinutes: delivery.totalMinutes,
        distanceKm: delivery.distanceKm,
        withinDefaultBudget:
          dish.price <= customer.profile.budget,
      };
    });

  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    rating: restaurant.rating,
    isOpen: restaurant.isOpen,
    locationSource: customer.locationSource,
    eligibleDishCount: dishes.length,
    dishes,
  };
}