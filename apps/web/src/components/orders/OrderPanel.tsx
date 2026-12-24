import {
  useEffect,
  useState,
} from "react";

import {
  CheckCircle2,
  Clock3,
  LoaderCircle,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  X,
} from "lucide-react";

import {
  getOrder,
  getOrderHistory,
} from "../../api/commerce";

import type {
  OrderDetails,
  OrderStatus,
  OrderSummary,
} from "../../types/commerce";

interface OrderPanelProps {
  webToken: string;

  disabled: boolean;

  onClose: () => void;

  onTrack: (orderId: string) => void;

  onCancel: (orderId: string) => void;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: "Order placed",

  ACCEPTED: "Accepted",

  PREPARING: "Preparing",

  OUT_FOR_DELIVERY: "Out for delivery",

  DELIVERED: "Delivered",

  CANCELLED: "Cancelled",
};

function money(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function OrderPanel({
  webToken,
  disabled,
  onClose,
  onTrack,
  onCancel,
}: OrderPanelProps) {
  const [orders, setOrders] =
    useState<OrderSummary[]>([]);

  const [selectedId, setSelectedId] =
    useState<string | null>(null);

  const [selectedOrder, setSelectedOrder] =
    useState<OrderDetails | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [detailsLoading, setDetailsLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [refreshVersion, setRefreshVersion] =
    useState(0);

  useEffect(() => {
    let active = true;

    async function loadOrders(): Promise<void> {
      setLoading(true);

      setError("");

      try {
        const result =
          await getOrderHistory(webToken);

        if (!active) {
          return;
        }

        setOrders(result.orders);
      } catch {
        if (active) {
          setError(
            "Unable to load your orders."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadOrders();

    return () => {
      active = false;
    };
  }, [webToken, refreshVersion]);

  useEffect(() => {
    if (!selectedId) {
      return;
    }

    const orderId = selectedId;

    let active = true;

    let timer:
      | ReturnType<typeof setTimeout>
      | undefined;

    async function loadDetails(
      firstLoad: boolean
    ): Promise<void> {
      if (firstLoad) {
        setDetailsLoading(true);

        setSelectedOrder(null);
      }

      try {
        const result = await getOrder(
          webToken,
          orderId
        );

        if (!active) {
          return;
        }

        if (result.id !== orderId) {
          throw new Error(
            "Unexpected order response."
          );
        }

        setSelectedOrder(result);

        setError("");

        setOrders((previous) =>
          previous.map((order) =>
            order.id === result.id
              ? {
                  ...order,
                  status: result.status,
                }
              : order
          )
        );

        if (
          result.status !== "DELIVERED" &&
          result.status !== "CANCELLED"
        ) {
          timer = setTimeout(() => {
            void loadDetails(false);
          }, 10000);
        }
      } catch {
        if (active) {
          setSelectedOrder(null);

          setError(
            "Unable to verify the current order status. Refresh to try again."
          );
        }
      } finally {
        if (active) {
          setDetailsLoading(false);
        }
      }
    }

    void loadDetails(true);

    return () => {
      active = false;

      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [
    selectedId,
    webToken,
    refreshVersion,
  ]);

  function refreshOrders(): void {
    setRefreshVersion(
      (previous) => previous + 1
    );
  }

  return (
    <div className="orders-overlay">
      <button
        type="button"
        className="orders-backdrop"
        aria-label="Close order history"
        onClick={onClose}
      />

      <section
        className="orders-panel"
        role="dialog"
        aria-modal="true"
        aria-label="My orders"
      >
        <header className="orders-header">
          <div className="orders-title">
            <PackageCheck size={23} />

            <h2>My orders</h2>
          </div>

          <div className="orders-header-actions">
            <button
              type="button"
              className="dashboard-icon-button"
              disabled={loading || detailsLoading}
              onClick={refreshOrders}
              aria-label="Refresh orders"
            >
              <RefreshCw size={18} />
            </button>

            <button
              type="button"
              className="dashboard-icon-button"
              aria-label="Close orders"
              onClick={onClose}
            >
              <X size={22} />
            </button>
          </div>
        </header>

        <div className="orders-content">
          {error && (
            <div
              className="dashboard-error"
              role="alert"
            >
              {error}
            </div>
          )}

          {loading && (
            <div className="orders-loading">
              <LoaderCircle
                size={22}
                className="spinner"
              />

              <span>Loading your orders…</span>
            </div>
          )}

          {!loading &&
            !error &&
            orders.length === 0 && (
              <div className="orders-empty">
                <ShoppingBag size={35} />

                <h3>No orders yet</h3>

                <p>
                  Your completed checkouts
                  will appear here.
                </p>
              </div>
            )}

          {!loading &&
            orders.map((order) => (
              <article
                key={order.id}
                className="order-card"
              >
                <button
                  type="button"
                  className="order-summary-button"
                  aria-expanded={
                    selectedId === order.id
                  }
                  onClick={() => {
                    setSelectedOrder(null);

                    setSelectedId(
                      selectedId === order.id
                        ? null
                        : order.id
                    );
                  }}
                >
                  <div className="order-summary-left">
                    <strong>
                      Order #{order.id.slice(0, 8)}
                    </strong>

                    <span
                      className={
                        `order-status ` +
                        `status-${order.status.toLowerCase()}`
                      }
                    >
                      {STATUS_LABELS[order.status]}
                    </span>
                  </div>

                  <div className="order-summary-right">
                    <strong>
                      {money(order.totalAmount)}
                    </strong>

                    <span>
                      <Clock3 size={14} />

                      {order.etaMinutes} min ETA
                    </span>
                  </div>
                </button>

                {selectedId === order.id &&
                  detailsLoading && (
                    <div className="orders-loading">
                      <LoaderCircle
                        size={18}
                        className="spinner"
                      />

                      Checking order…
                    </div>
                  )}

                {selectedId === order.id &&
                  selectedOrder?.id === order.id &&
                  !detailsLoading && (
                    <div className="order-details">
                      <h3>
                        {selectedOrder.restaurant.name}
                      </h3>

                      <p>
                        Placed{" "}
                        {formatDate(
                          selectedOrder.placedAt
                        )}
                      </p>

                      <div className="order-detail-items">
                        {selectedOrder.items.map(
                          (item) => (
                            <div
                              className="order-detail-item"
                              key={item.dishId}
                            >
                              <span>
                                {item.dishName} ×{" "}
                                {item.quantity}
                              </span>

                              <strong>
                                {money(item.subtotal)}
                              </strong>
                            </div>
                          )
                        )}
                      </div>

                      <h4>Order timeline</h4>

                      <div className="order-timeline">
                        {selectedOrder.events.map(
                          (event, index) => (
                            <div
                              key={
                                `${event.status}-${index}`
                              }
                              className="order-timeline-event"
                            >
                              <CheckCircle2
                                size={17}
                              />

                              <div>
                                <strong>
                                  {STATUS_LABELS[
                                    event.status
                                  ]}
                                </strong>

                                <p>{event.message}</p>

                                <time
                                  dateTime={
                                    event.createdAt
                                  }
                                >
                                  {formatDate(
                                    event.createdAt
                                  )}
                                </time>
                              </div>
                            </div>
                          )
                        )}
                      </div>

                      <div className="order-detail-actions">
                        <button
                          type="button"
                          className="track-order-button"
                          disabled={disabled}
                          onClick={() =>
                            onTrack(order.id)
                          }
                        >
                          Track in chat
                        </button>

                        {selectedOrder.canCancel &&
                          (
                            selectedOrder.status ===
                              "PLACED" ||
                            selectedOrder.status ===
                              "ACCEPTED"
                          ) && (
                            <button
                              type="button"
                              className="cancel-order-button"
                              disabled={disabled}
                              onClick={() =>
                                onCancel(order.id)
                              }
                            >
                              Cancel order
                            </button>
                          )}
                      </div>
                    </div>
                  )}
              </article>
            ))}
        </div>
      </section>
    </div>
  );
}