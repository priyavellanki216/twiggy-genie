import {
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";

import type {
  Cart,
} from "../../types/commerce";

interface CartPanelProps {
  cart: Cart | null;

  isOpen: boolean;

  loading: boolean;

  disabled: boolean;

  error: string;

  onClose: () => void;

  onRefresh: () => void;

  onQuantityChange: (
    dishId: string,
    quantity: number
  ) => void;

  onRemove: (dishId: string) => void;

  onCheckout: () => void;

  onClear: () => void;
}

function money(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export default function CartPanel({
  cart,
  isOpen,
  loading,
  disabled,
  error,
  onClose,
  onRefresh,
  onQuantityChange,
  onRemove,
  onCheckout,
  onClear,
}: CartPanelProps) {
  const items = cart?.items ?? [];

  const isEmpty = items.length === 0;

  const controlsDisabled =
    disabled || loading;

  const budgetPercentage =
    cart && cart.defaultBudget > 0
      ? Math.min(
          100,
          Math.round(
            (cart.totalAmount /
              cart.defaultBudget) *
              100
          )
        )
      : 0;

  const eligible =
    cart?.allItemsEligible === true &&
    items.every(
      (item) => item.eligible === true
    );

  return (
    <>
      {isOpen && (
        <button
          type="button"
          className="cart-overlay"
          aria-label="Close cart"
          onClick={onClose}
        />
      )}

      <aside
        className={
          isOpen
            ? "cart-panel cart-panel-open"
            : "cart-panel"
        }
        aria-label="Shopping cart"
      >
        <header className="cart-header">
          <div className="cart-title">
            <ShoppingBag size={22} />

            <h2>Your cart</h2>

            <span className="cart-count">
              {cart?.totalQuantity ?? 0}
            </span>
          </div>

          <div className="cart-header-actions">
            <button
              type="button"
              className="dashboard-icon-button"
              aria-label="Refresh cart"
              title="Refresh cart"
              disabled={controlsDisabled}
              onClick={onRefresh}
            >
              <RefreshCw
                size={17}
                className={
                  loading ? "spinner" : ""
                }
              />
            </button>

            <button
              type="button"
              className="dashboard-icon-button cart-close"
              aria-label="Close cart"
              onClick={onClose}
            >
              <X size={20} />
            </button>
          </div>
        </header>

        {error && (
          <div
            className="dashboard-error"
            role="alert"
          >
            {error}
          </div>
        )}

        {loading && !cart && (
          <p className="cart-loading">
            Loading your cart…
          </p>
        )}

        {!loading && !error && cart && isEmpty && (
          <section className="empty-cart">
            <div className="empty-cart-icon">
              <ShoppingBag size={34} />
            </div>

            <h3>Your cart is empty</h3>

            <p>
              Ask Genie to find something delicious
              and add your favourite dish.
            </p>
          </section>
        )}

        {cart && !isEmpty && (
          <>
            <div className="cart-scroll">
              <div className="cart-restaurant">
                <span>Ordering from</span>

                <strong>
                  {cart.restaurantName}
                </strong>
              </div>

              <div className="cart-items">
                {items.map((item) => (
                  <article
                    key={item.dishId}
                    className="cart-item"
                  >
                    <div className="cart-item-heading">
                      <div>
                        <h3>{item.name}</h3>

                        <p>
                          {money(item.unitPrice)} each
                        </p>
                      </div>

                      <strong>
                        {money(item.subtotal)}
                      </strong>
                    </div>

                    {item.allergens.length > 0 && (
                      <p className="cart-allergens">
                        Contains{" "}
                        {item.allergens.join(", ")}
                      </p>
                    )}

                    {!item.eligible && (
                      <div className="cart-item-warning">
                        <TriangleAlert size={15} />

                        <span>
                          This item is no longer eligible.
                        </span>
                      </div>
                    )}

                    <div className="cart-item-actions">
                      <div className="quantity-control">
                        <button
                          type="button"
                          aria-label={
                            `Decrease ${item.name} quantity`
                          }
                          disabled={controlsDisabled}
                          onClick={() => {
                            if (item.quantity === 1) {
                              onRemove(item.dishId);
                            } else {
                              onQuantityChange(
                                item.dishId,
                                item.quantity - 1
                              );
                            }
                          }}
                        >
                          <Minus size={15} />
                        </button>

                        <span>{item.quantity}</span>

                        <button
                          type="button"
                          aria-label={
                            `Increase ${item.name} quantity`
                          }
                          disabled={
                            controlsDisabled ||
                            item.quantity >= 100
                          }
                          onClick={() =>
                            onQuantityChange(
                              item.dishId,
                              item.quantity + 1
                            )
                          }
                        >
                          <Plus size={15} />
                        </button>
                      </div>

                      <button
                        type="button"
                        className="remove-item-button"
                        aria-label={`Remove ${item.name}`}
                        disabled={controlsDisabled}
                        onClick={() =>
                          onRemove(item.dishId)
                        }
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              <button
                type="button"
                className="clear-cart-button"
                disabled={controlsDisabled}
                onClick={() => {
                  if (
                    window.confirm(
                      "Remove all items from your cart?"
                    )
                  ) {
                    onClear();
                  }
                }}
              >
                <Trash2 size={15} />

                Clear cart
              </button>

              <section
                className={
                  cart.overBudget
                    ? "budget-card budget-exceeded"
                    : "budget-card"
                }
              >
                <div className="budget-heading">
                  <span>Default budget</span>

                  <strong>
                    {money(cart.defaultBudget)}
                  </strong>
                </div>

                <div className="budget-progress">
                  <div
                    className="budget-progress-fill"
                    style={{
                      width: `${budgetPercentage}%`,
                    }}
                  />
                </div>

                {cart.overBudget ? (
                  <p>
                    {money(cart.budgetExcess)} over
                    your budget.
                  </p>
                ) : (
                  <p>
                    {money(
                      cart.defaultBudget -
                        cart.totalAmount
                    )}{" "}
                    remaining.
                  </p>
                )}
              </section>

              {cart.requiresDoubleApproval && (
                <div className="cart-high-value-warning">
                  <TriangleAlert size={19} />

                  <span>
                    Orders above ₹2,000 require
                    two separate confirmations.
                  </span>
                </div>
              )}
            </div>

            <footer className="cart-footer">
              <div className="cart-total">
                <span>Total</span>

                <strong>
                  {money(cart.totalAmount)}
                </strong>
              </div>

              <p className="cart-total-quantity">
                {cart.totalQuantity}{" "}
                {cart.totalQuantity === 1
                  ? "item"
                  : "items"}
              </p>

              {!eligible && (
                <p className="cart-eligibility-error">
                  Remove unavailable or incompatible
                  items before checkout.
                </p>
              )}

              <button
                type="button"
                className="cart-checkout-button"
                disabled={
                  controlsDisabled ||
                  !eligible ||
                  Boolean(error)
                }
                onClick={onCheckout}
              >
                <ShieldCheck size={19} />

                Review order
              </button>

              <p className="checkout-note">
                You will review the order before
                confirming payment-free placement.
              </p>
            </footer>
          </>
        )}
      </aside>
    </>
  );
}