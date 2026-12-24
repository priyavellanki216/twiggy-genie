import { apiRequest } from "./client";

import type {
  Cart,
  CustomerDetails,
  CustomerProfile,
  DeliveryAddress,
  OrderDetails,
  OrderHistory,
} from "../types/commerce";

export function getProfile(
  token: string
): Promise<CustomerDetails> {
  return apiRequest<CustomerDetails>(
    "/profile",
    { token }
  );
}

export function updateProfile(
  token: string,
  profile: Partial<CustomerProfile>
): Promise<CustomerProfile> {
  return apiRequest<CustomerProfile>(
    "/profile",
    {
      method: "PATCH",

      token,

      body: profile,
    }
  );
}

export function createAddress(
  token: string,
  address: Omit<
    DeliveryAddress,
    "id" | "isDefault"
  >
): Promise<DeliveryAddress> {
  return apiRequest<DeliveryAddress>(
    "/addresses",
    {
      method: "POST",

      token,

      body: address,
    }
  );
}

export function getCart(
  token: string
): Promise<Cart> {
  return apiRequest<Cart>(
    "/cart",
    { token }
  );
}

export function addCartItem(
  token: string,
  dishId: string,
  quantity: number
): Promise<Cart> {
  return apiRequest<Cart>(
    "/cart/items",
    {
      method: "POST",

      token,

      body: {
        dishId,
        quantity,
      },
    }
  );
}

export function updateCartItem(
  token: string,
  dishId: string,
  quantity: number
): Promise<Cart> {
  return apiRequest<Cart>(
    `/cart/items/${encodeURIComponent(dishId)}`,
    {
      method: "PATCH",

      token,

      body: {
        quantity,
      },
    }
  );
}

export function removeCartItem(
  token: string,
  dishId: string
): Promise<Cart> {
  return apiRequest<Cart>(
    `/cart/items/${encodeURIComponent(dishId)}`,
    {
      method: "DELETE",

      token,
    }
  );
}

export function clearCart(
  token: string
): Promise<Cart> {
  return apiRequest<Cart>(
    "/cart",
    {
      method: "DELETE",

      token,
    }
  );
}

export function getOrderHistory(
  token: string
): Promise<OrderHistory> {
  return apiRequest<OrderHistory>(
    "/orders",
    { token }
  );
}

export function getOrder(
  token: string,
  orderId: string
): Promise<OrderDetails> {
  return apiRequest<OrderDetails>(
    `/orders/${encodeURIComponent(orderId)}`,
    { token }
  );
}