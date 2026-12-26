import LiveOrderTracker from "../orders/LiveOrderTracker";
import VoiceControls from "./VoiceControls";

import {
  getMealExperience,
  formatIndianTime,
} from "../../utils/mealTime";

import {
  Sunrise,
  Sun,
  Coffee,
  Moon,
  MoonStar,
  Utensils,
} from "lucide-react";

import {
  interpretHinglish,
} from "../../utils/hinglish";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  ArrowUp,
  Clock3,
  Flame,
  Leaf,
  LoaderCircle,
  Menu,
  ShoppingBag,
  Sparkles,
} from "lucide-react";

import MessageBubble from "./MessageBubble";

import ToolActivity from "./ToolActivity";

import ApprovalCard from "./ApprovalCard";

import type {
  AgentStatus,
  ChatMessage,
  ToolExecution,
} from "../../types/chat";

interface ChatPanelProps {
      webToken: string;
  customerName: string;

  messages: ChatMessage[];

  activities: ToolExecution[];

  busy: boolean;

  statusMessage: string;

  error: string;

  cartQuantity: number;

  approvalStatus: AgentStatus | undefined;

  onSend: (message: string) => void;

  onApprove: () => void;

  onDecline: () => void;

  onOpenSidebar: () => void;

  onOpenCart: () => void;
}

const suggestions = [
  {
    title: "Something spicy",

    description: "Under ₹300, within 30 minutes",

    message:
      "Find spicy vegetarian food under 300 rupees " +
      "that arrives within 30 minutes.",

    icon: Flame,
  },

  {
    title: "Vegetarian favourites",

    description: "Discover eligible vegetarian dishes",

    message:
      "Find vegetarian food under 300 rupees.",

    icon: Leaf,
  },

  {
    title: "Quick delivery",

    description: "Food arriving within 25 minutes",

    message:
      "Find food that arrives within 25 minutes.",

    icon: Clock3,
  },

  {
    title: "Check my cart",

    description: "Review items and total amount",

    message: "Show my cart",

    icon: ShoppingBag,
  },
];

export default function ChatPanel({
    webToken,
  customerName,
  messages,
  activities,
  busy,
  statusMessage,
  error,
  cartQuantity,
  approvalStatus,
  onSend,
  onApprove,
  onDecline,
  onOpenSidebar,
  onOpenCart,
}: ChatPanelProps) {

      // Track the most recently referenced order
  // in the current conversation.

  const trackedOrderId = [...messages]
    .reverse()
    .find(
      (message) =>
        message.role === "assistant" &&
        Boolean(message.orderId)
    )
    ?.orderId;

    const [draft, setDraft] = useState("");

  const [currentTime, setCurrentTime] =
    useState(() => new Date());

  useEffect(() => {
    function refreshTime() {
      setCurrentTime(new Date());
    }

    const timer = window.setInterval(
      refreshTime,
      60000
    );

    document.addEventListener(
      "visibilitychange",
      refreshTime
    );

    return () => {
      window.clearInterval(timer);

      document.removeEventListener(
        "visibilitychange",
        refreshTime
      );
    };
  }, []);

  const meal = getMealExperience(currentTime);

  const mealIcons = {
    breakfast: Sunrise,
    lunch: Sun,
    snacks: Coffee,
    dinner: Moon,
    "late-night": MoonStar,
  };

  const MealIcon = mealIcons[meal.period];

  const currentSuggestions = [
    ...meal.suggestions.map(
      (suggestion, index) => ({
        ...suggestion,
        icon: index === 0
          ? MealIcon
          : Utensils,
      })
    ),

    ...suggestions,
  ];

  const bottomRef =
    useRef<HTMLDivElement>(null);

  const inputRef =
    useRef<HTMLTextAreaElement>(null);

  const firstName =
    customerName.trim().split(/\s+/)[0] ||
    "there";

  useEffect(() => {
    if (messages.length === 0 && !busy) {
      const scrollArea =
        bottomRef.current?.closest(".chat-scroll");

      scrollArea?.scrollTo({
        top: 0,
      });

      return;
    }

    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [
    messages,
    activities,
    busy,
    approvalStatus,
    error,
  ]);

  function submitMessage(): void {
    const message = interpretHinglish(
      draft.trim()
    );

    if (
      !message ||
      busy ||
      message.length > 2000
    ) {
      return;
    }

    if (
      approvalStatus &&
      /^yes[.!]?$/i.test(message)
    ) {
      setDraft("");
      onApprove();
      return;
    }

    if (
      approvalStatus &&
      /^no[.!]?$/i.test(message)
    ) {
      setDraft("");
      onDecline();
      return;
    }

    setDraft("");

    onSend(message);

    inputRef.current?.focus();
  }

  return (
    <main className="chat-panel">
      <header className="chat-header">
        <div className="chat-header-left">
          <button
            type="button"
            className="dashboard-icon-button mobile-menu-button"
            onClick={onOpenSidebar}
            aria-label="Open navigation"
          >
            <Menu size={22} />
          </button>

          <div className="chat-header-title">
            <h1>Genie</h1>

            <span>Food ordering assistant</span>
          </div>
        </div>

        <button
          type="button"
          className="mobile-cart-button"
          onClick={onOpenCart}
          aria-label={`Open cart with ${cartQuantity} items`}
        >
          <ShoppingBag size={20} />

          <span>{cartQuantity}</span>
        </button>
      </header>

      <div
        className="chat-scroll"
        aria-label="Conversation"
      >
        <div className="chat-content">
          {messages.length === 0 && !busy && (
            <section className="chat-welcome">
              <div className="welcome-genie-icon">
                <Sparkles size={34} />
              </div>

              <h2>
                {meal.greeting}, {firstName}
                {meal.period === "late-night" ? "?" : "!"}
              </h2>

              <p>{meal.subtitle}</p>

              <div
                className="meal-time-badge"
                aria-label="Current meal period in India"
              >
                <MealIcon size={16} />

                <strong>{meal.label}</strong>

                <span className="meal-time-divider" />

                <span>
                  {formatIndianTime(currentTime)} IST
                </span>
              </div>

              <div className="suggestion-grid">
                {currentSuggestions.map((suggestion) => {
                  const Icon = suggestion.icon;

                  return (
                    <button
                      type="button"
                      key={suggestion.title}
                      className="suggestion-card"
                      disabled={busy}
                      onClick={() =>
                        onSend(suggestion.message)
                      }
                    >
                      <span className="suggestion-icon">
                        <Icon size={21} />
                      </span>

                      <strong>
                        {suggestion.title}
                      </strong>

                      <span>
                        {suggestion.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
            />
          ))}

            {trackedOrderId && (
            <LiveOrderTracker
              key={trackedOrderId}
              orderId={trackedOrderId}
              token={webToken}
            />
          )}

          {busy && (
            <section
              className="genie-working"
              role="status"
            >
              <div className="genie-working-heading">
                <LoaderCircle
                  size={18}
                  className="spinner"
                />

                <span>
                  {statusMessage ||
                    "Genie is working…"}
                </span>
              </div>

              <ToolActivity
                activities={activities}
              />
            </section>
          )}

          {approvalStatus && !busy && (
            <ApprovalCard
              status={approvalStatus}
              disabled={busy}
              onApprove={onApprove}
              onDecline={onDecline}
            />
          )}

          {error && (
            <div
              className="dashboard-error"
              role="alert"
            >
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      <footer className="chat-composer-area">
        <VoiceControls
          key={messages[0]?.id ?? "empty-chat"}
          busy={busy}
          latestReply={
            [...messages]
              .reverse()
              .find(
                (message) =>
                  message.role === "assistant" &&
                  Boolean(message.content.trim())
              )?.content ?? ""
          }
          onTranscript={(text) => {
            setDraft(text);
            inputRef.current?.focus();
          }}
        />
        {draft.trim() &&
          interpretHinglish(draft.trim()) !== draft.trim() && (
            <div
              role="status"
              style={{
                padding: "10px 14px",
                marginBottom: "10px",
                borderRadius: "12px",
                border: "1px solid #fed7aa",
                background: "#fff7ed",
                color: "#9a3412",
                fontSize: "13px",
                lineHeight: 1.5,
                overflowWrap: "anywhere",
              }}
            >
              <strong>Hinglish understood</strong>
              <div>
                {interpretHinglish(draft.trim())}
              </div>
            </div>
          )}

        <form
          className="chat-composer"
          onSubmit={(event) => {
            event.preventDefault();

            submitMessage();
          }}
        >
          <textarea
            ref={inputRef}
            value={draft}
            rows={2}
            maxLength={2000}
            placeholder="Ask Genie in English or Hinglish…"
            aria-label="Message Genie"
            disabled={busy}
            onChange={(event) =>
              setDraft(event.target.value)
            }
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();

                submitMessage();
              }
            }}
          />

          <button
            type="submit"
            className="chat-send-button"
            aria-label="Send message"
            disabled={
              busy || !draft.trim()
            }
          >
            {busy ? (
              <LoaderCircle
                size={21}
                className="spinner"
              />
            ) : (
              <ArrowUp size={23} />
            )}
          </button>
        </form>

        <div className="chat-composer-note">
          <span>
            Orders require your confirmation.
          </span>

          <span>
            {draft.length}/2000
          </span>
        </div>
      </footer>
    </main>
  );
}