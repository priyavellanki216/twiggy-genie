import {
  prisma,
} from "../../lib/prisma.js";

// =====================================================
// CUSTOMER PREFERENCE TYPES
// =====================================================

export interface FavouriteDish {
  dishId: string;

  restaurantId: string;

  restaurantName: string;

  orderCount: number;
}

export interface CustomerPreferences {
  deliveredOrders: number;

  favourites: FavouriteDish[];
}

// =====================================================
// RECOGNISE CUSTOMER PREFERENCE REQUESTS
// =====================================================

export function parsePreferenceIntent(
  message: string
): "SHOW_USUAL" | "ADD_USUAL" | undefined {
  const text = message
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/^please\s+/, "")
    .replace(/\s+please$/, "")
    .replace(/\s+/g, " ");

  if (
    /^(?:my usual|what['’]s my usual|what is my usual|show my usual|suggest my usual|order my usual|what do i usually order|what is my favourite dish|what is my favorite dish)$/.test(
      text
    )
  ) {
    return "SHOW_USUAL";
  }

  if (
    /^add my usual(?: to (?:my )?cart)?$/.test(
      text
    )
  ) {
    return "ADD_USUAL";
  }

  return undefined;
}

// =====================================================
// AUTHORISED CUSTOMER ORDER HISTORY
// =====================================================

export async function getCustomerPreferences(
  userId: string
): Promise<CustomerPreferences> {
  if (!userId) {
    throw new Error(
      "Authenticated customer required."
    );
  }

  // Only successfully delivered orders are considered.

  const orders = await prisma.order.findMany({
    where: {
      userId,

      status: "DELIVERED",
    },

    orderBy: [
      {
        deliveredAt: "desc",
      },
      {
        id: "desc",
      },
    ],

    take: 20,

    select: {
      restaurantId: true,

      restaurant: {
        select: {
          name: true,
        },
      },

      items: {
        select: {
          dishId: true,
        },

        orderBy: {
          dishId: "asc",
        },
      },
    },
  });

  const favourites = new Map<
    string,
    FavouriteDish
  >();

  for (const order of orders) {
    for (const item of order.items) {
      const existing =
        favourites.get(item.dishId);

      if (existing) {
        existing.orderCount++;
      } else {
        favourites.set(
          item.dishId,
          {
            dishId: item.dishId,

            restaurantId:
              order.restaurantId,

            restaurantName:
              order.restaurant.name,

            orderCount: 1,
          }
        );
      }
    }
  }

  // More frequent dishes are ranked first.
  // Recent orders break frequency ties.

  const ranked = [...favourites.values()]
    .sort(
      (a, b) =>
        b.orderCount - a.orderCount
    );

  return {
    deliveredOrders: orders.length,

    favourites: ranked,
  };
}