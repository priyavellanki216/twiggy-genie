export type Diet =
  | "veg"
  | "jain"
  | "eggetarian"
  | "nonveg";

export interface CustomerProfile {
  diet: Diet;

  allergens: string[];

  city: string;

  budget: number;
}

export interface Customer {
  id: string;

  name: string;

  email: string;
}

export interface DeliveryAddress {
  id: string;

  label: string;

  addressLine: string;

  city: string;

  latitude: number;

  longitude: number;

  isDefault: boolean;
}

export interface CustomerDetails extends Customer {
  profile: CustomerProfile;

  addresses: DeliveryAddress[];
}

export interface SignupInput {
  name: string;

  email: string;

  password: string;

  profile: CustomerProfile;
}

export interface LoginInput {
  email: string;

  password: string;
}

export interface AuthResult {
  token: string;

  user: Customer;
}

export interface McpTokenResult {
  token: string;

  tokenId: string;

  tokenType: string;

  expiresAt: string;
}

export interface CartItem {
  dishId: string;

  name: string;

  restaurantId: string;

  restaurantName: string;

  quantity: number;

  unitPrice: number;

  subtotal: number;

  vegType: "veg" | "egg" | "nonveg";

  jainFriendly: boolean;

  allergens: string[];

  spiceLevel: number;

  prepMinutes: number;

  eligible: boolean;

  violations: {
    code: string;
    message: string;
    allergens?: string[];
  }[];
}

export interface Cart {
  cartId: string;

  version: number;

  restaurantId: string | null;

  restaurantName: string | null;

  items: CartItem[];

  distinctItems: number;

  totalQuantity: number;

  currency: "INR";

  totalAmount: number;

  defaultBudget: number;

  overBudget: boolean;

  budgetExcess: number;

  requiresDoubleApproval: boolean;

  allItemsEligible: boolean;
}

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface OrderItem {
  dishId: string;

  dishName: string;

  quantity: number;

  unitPrice: number;

  subtotal: number;
}

export interface OrderEvent {
  status: OrderStatus;

  message: string;

  createdAt: string;
}

export interface OrderSummary {
  id: string;

  status: OrderStatus;

  totalAmount: number;

  etaMinutes: number;
}

export interface OrderDetails extends OrderSummary {
  placedAt: string;

  deliveredAt: string | null;

  cancelledAt: string | null;

  cancelReason: string | null;

  nextStatusAt: string | null;

  restaurant: {
    id: string;

    name: string;

    cuisine: string;
  };

  items: OrderItem[];

  events: OrderEvent[];

  currency: "INR";

  canCancel: boolean;

  isCompleted: boolean;
}

export interface OrderHistory {
  count: number;

  orders: OrderSummary[];
}