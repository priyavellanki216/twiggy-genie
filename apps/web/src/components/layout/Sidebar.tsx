import {
  History,
  LogOut,
  MapPin,
  MessageSquare,
  Plus,
  ReceiptText,
  Sparkles,
  X,
} from "lucide-react";

import type {
  CustomerDetails,
} from "../../types/commerce";

import type {
  ConversationSummary,
} from "../../api/conversations";

interface SidebarProps {
  customer: CustomerDetails;

  conversations: ConversationSummary[];

  activeConversationId: string | undefined;

  isOpen: boolean;

  loading: boolean;

  disabled: boolean;

  onNewChat: () => void;

  onSelectConversation: (
    conversationId: string
  ) => void;

  onShowOrders: () => void;

  onClose: () => void;

  onLogout: () => void;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
}

function getDietLabel(
  diet: CustomerDetails["profile"]["diet"]
): string {
  const labels = {
    veg: "Vegetarian",
    jain: "Jain",
    eggetarian: "Eggetarian",
    nonveg: "Non-vegetarian",
  };

  return labels[diet];
}

export default function Sidebar({
  customer,
  conversations,
  activeConversationId,
  isOpen,
  loading,
  disabled,
  onNewChat,
  onSelectConversation,
  onShowOrders,
  onClose,
  onLogout,
}: SidebarProps) {
  const profile = customer.profile;

  return (
    <>
      {isOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={onClose}
        />
      )}

      <aside
        className={
          isOpen
            ? "genie-sidebar sidebar-open"
            : "genie-sidebar"
        }
      >
        <div className="sidebar-header">
          <div className="dashboard-brand">
            <span className="dashboard-brand-icon">
              <Sparkles size={23} />
            </span>

            <div>
              <strong>Twiggy</strong>

              <span>Genie</span>
            </div>
          </div>

          <button
            type="button"
            className="dashboard-icon-button sidebar-close"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-location">
          <MapPin size={16} />

          <span>{profile.city}</span>
        </div>

        <button
          type="button"
          className="new-chat-button"
          disabled={disabled}
          onClick={onNewChat}
        >
          <Plus size={19} />

          New conversation
        </button>

        <button
          type="button"
          className="sidebar-navigation-button"
          disabled={disabled}
          onClick={onShowOrders}
        >
          <ReceiptText size={19} />

          My orders
        </button>

        <div className="sidebar-history-heading">
          <History size={16} />

          <span>Recent conversations</span>
        </div>

        <nav
          className="conversation-list"
          aria-label="Recent conversations"
        >
          {loading && (
            <p className="sidebar-empty">
              Loading conversations…
            </p>
          )}

          {!loading &&
            conversations.length === 0 && (
              <p className="sidebar-empty">
                Your conversations will appear here.
              </p>
            )}

          {conversations.map((conversation) => (
            <button
              type="button"
              key={conversation.id}
              disabled={disabled}
              className={
                conversation.id === activeConversationId
                  ? "conversation-link conversation-active"
                  : "conversation-link"
              }
              aria-current={
                conversation.id === activeConversationId
                  ? "page"
                  : undefined
              }
              onClick={() =>
                onSelectConversation(
                  conversation.id
                )
              }
            >
              <MessageSquare size={16} />

              <span>
                {conversation.title?.trim() ||
                  "Food conversation"}
              </span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="preference-card">
            <span className="preference-heading">
              Your preferences
            </span>

            <div className="preference-row">
              <span>Diet</span>

              <strong>
                {getDietLabel(profile.diet)}
              </strong>
            </div>

            <div className="preference-row">
              <span>Budget</span>

              <strong>
                ₹{profile.budget.toLocaleString("en-IN")}
              </strong>
            </div>

            <div className="preference-allergens">
              <span>Allergies</span>

              <strong>
                {profile.allergens.length > 0
                  ? profile.allergens.join(", ")
                  : "None saved"}
              </strong>
            </div>
          </div>

          <div className="sidebar-account">
            <div className="customer-avatar">
              {getInitials(customer.name)}
            </div>

            <div className="customer-information">
              <strong>{customer.name}</strong>

              <span>{profile.city}</span>
            </div>

            <button
              type="button"
              className="dashboard-icon-button"
              aria-label="Sign out"
              title="Sign out"
              disabled={disabled}
              onClick={onLogout}
            >
              <LogOut size={19} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}