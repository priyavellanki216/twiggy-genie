import {
  Check,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-react";

import type {
  AgentStatus,
} from "../../types/chat";

interface ApprovalCardProps {
  status: AgentStatus;

  disabled: boolean;

  onApprove: () => void;

  onDecline: () => void;
}

export default function ApprovalCard({
  status,
  disabled,
  onApprove,
  onDecline,
}: ApprovalCardProps) {
  const isCheckout =
    status === "APPROVAL_REQUIRED";

  const isHighValue =
    status === "SECOND_APPROVAL_REQUIRED";

  const isCancellation =
    status === "CANCELLATION_APPROVAL_REQUIRED";

  if (
    !isCheckout &&
    !isHighValue &&
    !isCancellation
  ) {
    return null;
  }

  const title = isCancellation
    ? "Confirm cancellation"
    : isHighValue
      ? "Second confirmation required"
      : "Review your order";

  const description = isCancellation
    ? "Are you sure you want to cancel this order?"
    : isHighValue
      ? "Your order exceeds ₹2,000. Please confirm once more to place it."
      : "Check the items, total, delivery address and ETA shown above before continuing.";

  const approveLabel = isCancellation
    ? "Yes, cancel order"
    : isHighValue
      ? "Confirm again and place order"
      : "Yes, continue";

  const declineLabel = isCancellation
    ? "Keep my order"
    : "No, go back";

  return (
    <section
      className={
        isCancellation
          ? "approval-card cancellation-approval"
          : isHighValue
            ? "approval-card high-value-approval"
            : "approval-card"
      }
      aria-label={title}
    >
      <div className="approval-header">
        <div className="approval-icon">
          {isCancellation || isHighValue ? (
            <TriangleAlert size={22} />
          ) : (
            <ShieldCheck size={22} />
          )}
        </div>

        <div>
          <h3>{title}</h3>

          <p>{description}</p>
        </div>
      </div>

      {isHighValue && (
        <div className="approval-step">
          Approval 2 of 2
        </div>
      )}

      <div className="approval-actions">
        <button
          type="button"
          className="approval-decline-button"
          disabled={disabled}
          onClick={onDecline}
        >
          <X size={17} />

          {declineLabel}
        </button>

        <button
          type="button"
          disabled={disabled}
          className={
            isCancellation
              ? "approval-confirm-button approval-danger"
              : "approval-confirm-button"
          }
          onClick={onApprove}
        >
          <Check size={17} />

          {approveLabel}
        </button>
      </div>
    </section>
  );
}