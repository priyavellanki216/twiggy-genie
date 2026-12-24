import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import Sidebar from "../components/layout/Sidebar";

import ChatPanel from "../components/chat/ChatPanel";

import CartPanel from "../components/cart/CartPanel";

import OrderPanel from "../components/orders/OrderPanel";

import {
  getCart,
  updateCartItem,
  removeCartItem,
  clearCart,
} from "../api/commerce";

import {
  getConversations,
  getConversationMessages,
} from "../api/conversations";

import type {
  ConversationSummary,
} from "../api/conversations";

import {
  streamChatMessage,
} from "../api/chat";

import { ApiError } from "../api/client";

import type {
  Cart,
  CustomerDetails,
} from "../types/commerce";

import type {
  AgentStatus,
  ChatMessage,
  ChatRequest,
  ToolExecution,
} from "../types/chat";

import "../styles/dashboard.css";

interface GenieDashboardProps {
  customer: CustomerDetails;

  webToken: string;

  mcpToken: string;

  onLogout: () => void;
}

interface PendingApproval {
  id: string;

  conversationId: string;

  status: AgentStatus;
}

function isApprovalStatus(
  status: AgentStatus
): boolean {
  return (
    status === "APPROVAL_REQUIRED" ||
    status === "SECOND_APPROVAL_REQUIRED" ||
    status === "CANCELLATION_APPROVAL_REQUIRED"
  );
}

function getErrorMessage(
  error: unknown,
  fallback: string
): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return (
        "Your session has expired. " +
        "Please sign out and sign in again."
      );
    }

    return error.message;
  }

  return fallback;
}

export default function GenieDashboard({
  customer,
  webToken,
  mcpToken,
  onLogout,
}: GenieDashboardProps) {
  const [conversations, setConversations] =
    useState<ConversationSummary[]>([]);

  const [
    activeConversationId,
    setActiveConversationId,
  ] = useState<string | undefined>();

  const [messages, setMessages] =
    useState<ChatMessage[]>([]);

  const [activities, setActivities] =
    useState<ToolExecution[]>([]);

  const [cart, setCart] =
    useState<Cart | null>(null);

  const [pendingApproval, setPendingApproval] =
    useState<PendingApproval | null>(null);

  const [busy, setBusy] = useState(false);

  const [cartLoading, setCartLoading] =
    useState(true);

  const [historyLoading, setHistoryLoading] =
    useState(true);

  const [statusMessage, setStatusMessage] =
    useState("");

  const [chatError, setChatError] =
    useState("");

  const [cartError, setCartError] =
    useState("");

  const [historyError, setHistoryError] =
    useState("");

  const [sidebarOpen, setSidebarOpen] =
    useState(false);

  const [cartOpen, setCartOpen] =
    useState(false);

  const [ordersOpen, setOrdersOpen] =
    useState(false);

  // Synchronous lock prevents duplicate submissions.
  const operationLock = useRef(false);

  const cartRequestId = useRef(0);

  const historyRequestId = useRef(0);

  const streamController =
    useRef<AbortController | null>(null);

  const mounted = useRef(true);

  // ============================================
  // CART RETRIEVAL
  // ============================================

  const refreshCart = useCallback(
    async (): Promise<void> => {
      const requestId = ++cartRequestId.current;

      setCartLoading(true);

      try {
        const currentCart =
          await getCart(webToken);

        if (
          mounted.current &&
          requestId === cartRequestId.current
        ) {
          setCart(currentCart);

          setCartError("");
        }
      } catch (error) {
        if (
          mounted.current &&
          requestId === cartRequestId.current
        ) {
          setCartError(
            getErrorMessage(
              error,
              "Unable to load your cart."
            )
          );
        }
      } finally {
        if (
          mounted.current &&
          requestId === cartRequestId.current
        ) {
          setCartLoading(false);
        }
      }
    },
    [webToken]
  );

  // ============================================
  // CONVERSATION HISTORY
  // ============================================

  const refreshConversations = useCallback(
    async (): Promise<void> => {
      const requestId =
        ++historyRequestId.current;

      setHistoryLoading(true);

      try {
        const result =
          await getConversations(webToken);

        if (
          mounted.current &&
          requestId === historyRequestId.current
        ) {
          setConversations(
            result.conversations
          );

          setHistoryError("");
        }
      } catch (error) {
        if (
          mounted.current &&
          requestId === historyRequestId.current
        ) {
          setHistoryError(
            getErrorMessage(
              error,
              "Unable to retrieve conversation history."
            )
          );
        }
      } finally {
        if (
          mounted.current &&
          requestId === historyRequestId.current
        ) {
          setHistoryLoading(false);
        }
      }
    },
    [webToken]
  );

  // ============================================
  // INITIALIZATION AND CLEANUP
  // ============================================

      useEffect(() => {
    mounted.current = true;

    let cancelled = false;

    const initialCartRequest =
      ++cartRequestId.current;

    const initialHistoryRequest =
      ++historyRequestId.current;

    async function initializeCart(): Promise<void> {
      try {
        const currentCart =
          await getCart(webToken);

        if (
          cancelled ||
          initialCartRequest !==
            cartRequestId.current
        ) {
          return;
        }

        setCart(currentCart);

        setCartError("");
      } catch (error) {
        if (
          cancelled ||
          initialCartRequest !==
            cartRequestId.current
        ) {
          return;
        }

        setCartError(
          getErrorMessage(
            error,
            "Unable to load your cart."
          )
        );
      } finally {
        if (
          !cancelled &&
          initialCartRequest ===
            cartRequestId.current
        ) {
          setCartLoading(false);
        }
      }
    }

    async function initializeHistory(): Promise<void> {
      try {
        const result =
          await getConversations(webToken);

        if (
          cancelled ||
          initialHistoryRequest !==
            historyRequestId.current
        ) {
          return;
        }

        setConversations(
          result.conversations
        );

        setHistoryError("");
      } catch (error) {
        if (
          cancelled ||
          initialHistoryRequest !==
            historyRequestId.current
        ) {
          return;
        }

        setHistoryError(
          getErrorMessage(
            error,
            "Unable to retrieve conversation history."
          )
        );
      } finally {
        if (
          !cancelled &&
          initialHistoryRequest ===
            historyRequestId.current
        ) {
          setHistoryLoading(false);
        }
      }
    }

    void initializeCart();

    void initializeHistory();

    const abortActiveStream = () => {
      streamController.current?.abort();
    };

    return () => {
      cancelled = true;

      mounted.current = false;

      abortActiveStream();
    };
  }, [webToken]);

  // ============================================
  // NEW CONVERSATION
  // ============================================

  function startNewConversation(): void {
    if (operationLock.current) {
      return;
    }

    setActiveConversationId(undefined);

    setMessages([]);

    setActivities([]);

    setPendingApproval(null);

    setChatError("");

    setStatusMessage("");

    setSidebarOpen(false);

    setOrdersOpen(false);
  }

  // ============================================
  // LOAD EXISTING CONVERSATION
  // ============================================

  async function selectConversation(
    conversationId: string
  ): Promise<void> {
    if (operationLock.current) {
      return;
    }

    if (
      conversationId === activeConversationId
    ) {
      setSidebarOpen(false);

      return;
    }

    operationLock.current = true;

    setBusy(true);

    setSidebarOpen(false);

    setPendingApproval(null);

    setChatError("");

    setActivities([]);

    setStatusMessage(
      "Loading conversation…"
    );

    try {
      const result =
        await getConversationMessages(
          webToken,
          conversationId
        );

      if (!mounted.current) {
        return;
      }

      setActiveConversationId(
        conversationId
      );

      setMessages(result.messages);
    } catch (error) {
      if (mounted.current) {
        setChatError(
          getErrorMessage(
            error,
            "Unable to open this conversation."
          )
        );
      }
    } finally {
      operationLock.current = false;

      if (mounted.current) {
        setBusy(false);

        setStatusMessage("");
      }
    }
  }

  // ============================================
  // STREAMING GENIE EXECUTION
  // ============================================

  async function sendMessage(
    text: string,
    approval?: PendingApproval
  ): Promise<void> {
    const message = text.trim();

    if (
      operationLock.current ||
      !message ||
      message.length > 2000
    ) {
      return;
    }

    // Approval must belong to the active
    // conversation and current request.
    if (approval) {
      if (
        !pendingApproval ||
        pendingApproval.id !== approval.id ||
        approval.conversationId !==
          activeConversationId ||
        !/^(yes|no)$/i.test(message)
      ) {
        setChatError(
          "This approval is no longer available. " +
            "Request a fresh preview."
        );

        return;
      }
    }

    operationLock.current = true;

    setBusy(true);

    setChatError("");

    setActivities([]);

    setPendingApproval(null);

    setCartOpen(false);

    setSidebarOpen(false);

    setOrdersOpen(false);

    setStatusMessage(
      "Understanding your request…"
    );

    const controller =
      new AbortController();

    streamController.current = controller;

    const input: ChatRequest = {
      message,

      ...(activeConversationId
        ? {
            conversationId:
              activeConversationId,
          }
        : {}),

      ...(approval
        ? {
            approvalRequestId:
              approval.id,
          }
        : {}),
    };

    const customerMessage: ChatMessage = {
      id: crypto.randomUUID(),

      role: "user",

      content: message,

      createdAt: new Date().toISOString(),
    };

    setMessages((previous) => [
      ...previous,
      customerMessage,
    ]);

    try {
      const result = await streamChatMessage(
        mcpToken,
        input,
        {
          onConversation: (conversationId) => {
            if (
              mounted.current &&
              !controller.signal.aborted &&
              !activeConversationId
            ) {
              setActiveConversationId(
                conversationId
              );
            }
          },

          onStatus: (status) => {
            if (
              mounted.current &&
              !controller.signal.aborted
            ) {
              setStatusMessage(status);
            }
          },

          onToolStart: (toolName) => {
            if (
              !mounted.current ||
              controller.signal.aborted
            ) {
              return;
            }

            setActivities((previous) => [
              ...previous,

              {
                toolName,
                state: "RUNNING",
              },
            ]);
          },

          onToolComplete: (trace) => {
            if (
              !mounted.current ||
              controller.signal.aborted
            ) {
              return;
            }

            setActivities((previous) => {
              const index =
                previous.findIndex(
                  (activity) =>
                    activity.toolName ===
                      trace.toolName &&
                    activity.state === "RUNNING"
                );

              const completed: ToolExecution = {
                toolName: trace.toolName,

                state: trace.success
                  ? "COMPLETED"
                  : "FAILED",

                latencyMs: trace.latencyMs,
              };

              if (index === -1) {
                return [
                  ...previous,
                  completed,
                ];
              }

              const updated = [...previous];

              updated[index] = completed;

              return updated;
            });

            if (
              trace.success &&
              (
                trace.toolName === "add_to_cart" ||
                trace.toolName === "place_order"
              )
            ) {
              void refreshCart();
            }
          },
        },
        controller.signal
      );

      if (
        !mounted.current ||
        controller.signal.aborted
      ) {
        return;
      }

      if (
        activeConversationId &&
        result.conversationId !==
          activeConversationId
      ) {
        throw new Error(
          "Conversation mismatch."
        );
      }

      setActiveConversationId(
        result.conversationId
      );

      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),

        role: "assistant",

        content: result.message,

        createdAt: new Date().toISOString(),

        status: result.status,

        tools: result.metrics?.toolTrace ?? [],

        ...(result.orderId
          ? {
              orderId: result.orderId,
            }
          : {}),
      };

      setMessages((previous) => [
        ...previous,
        assistantMessage,
      ]);

      // Only a fresh backend response can
      // produce actionable approval controls.
      if (isApprovalStatus(result.status)) {
        if (
          result.approvalRequestId &&
          result.approvalRequestId !==
            approval?.id
        ) {
          setPendingApproval({
            id: result.approvalRequestId,

            conversationId:
              result.conversationId,

            status: result.status,
          });
        } else {
          setChatError(
            "The approval request could not be verified. " +
              "Please request a new preview."
          );
        }
      }
    } catch (error) {
      if (
        mounted.current &&
        !controller.signal.aborted
      ) {
        setPendingApproval(null);

        setChatError(
          getErrorMessage(
            error,
            "The request could not be confirmed. " +
              "Check your cart and order history " +
              "before repeating an action."
          )
        );
      }
    } finally {
      if (
        streamController.current === controller
      ) {
        streamController.current = null;
      }

      if (mounted.current) {
        setActivities([]);

        setStatusMessage("");

        setBusy(false);

        void refreshCart();

        void refreshConversations();
      }

      operationLock.current = false;
    }
  }

  // ============================================
  // EXPLICIT APPROVAL AND REJECTION
  // ============================================

  function approveRequest(): void {
    if (
      !pendingApproval ||
      operationLock.current
    ) {
      return;
    }

    void sendMessage(
      "Yes",
      pendingApproval
    );
  }

  function declineRequest(): void {
    if (
      !pendingApproval ||
      operationLock.current
    ) {
      return;
    }

    void sendMessage(
      "No",
      pendingApproval
    );
  }

  // ============================================
  // DIRECT CART MODIFICATIONS
  // ============================================

  async function modifyCart(
    operation: () => Promise<Cart>
  ): Promise<void> {
    if (
      operationLock.current ||
      cartLoading
    ) {
      return;
    }

    operationLock.current = true;

    cartRequestId.current++;

    setCartLoading(true);

    setCartError("");

    setBusy(true);

    setStatusMessage(
      "Updating your cart…"
    );

    if (pendingApproval) {
      setPendingApproval(null);

      setChatError(
        "The previous approval has been dismissed. " +
          "Review your updated cart before checkout."
      );
    }

    try {
      const updatedCart = await operation();

      if (mounted.current) {
        setCart(updatedCart);
      }
    } catch (error) {
      if (mounted.current) {
        const reason = getErrorMessage(
          error,
          "Unable to confirm the cart update."
        );

        await refreshCart();

        setCartError(reason);
      }
    } finally {
      operationLock.current = false;

      if (mounted.current) {
        setCartLoading(false);

        setBusy(false);

        setStatusMessage("");
      }
    }
  }

  // ============================================
  // RENDER APPLICATION
  // ============================================

  return (
    <div className="genie-dashboard">
      <Sidebar
        customer={customer}

        conversations={conversations}

        activeConversationId={
          activeConversationId
        }

        isOpen={sidebarOpen}

        loading={historyLoading}

        disabled={busy}

        onNewChat={startNewConversation}

        onSelectConversation={(id) => {
          void selectConversation(id);
        }}

        onShowOrders={() => {
          setSidebarOpen(false);

          setOrdersOpen(true);
        }}

        onClose={() => {
          setSidebarOpen(false);
        }}

        onLogout={onLogout}
      />

            <ChatPanel
        webToken={webToken}

        customerName={customer.name}

        messages={messages}

        activities={activities}

        busy={busy}

        statusMessage={statusMessage}

        error={chatError || historyError}

        cartQuantity={
          cart?.totalQuantity ?? 0
        }

        approvalStatus={
          pendingApproval?.status
        }

        onSend={(message) => {
          void sendMessage(message);
        }}

        onApprove={approveRequest}

        onDecline={declineRequest}

        onOpenSidebar={() => {
          setCartOpen(false);

          setSidebarOpen(true);
        }}

        onOpenCart={() => {
          setSidebarOpen(false);

          setCartOpen(true);

          if (!operationLock.current) {
            void refreshCart();
          }
        }}
      />

      <CartPanel
        cart={cart}

        isOpen={cartOpen}

        loading={cartLoading}

        disabled={busy}

        error={cartError}

        onClose={() => {
          setCartOpen(false);
        }}

        onRefresh={() => {
          void refreshCart();
        }}

        onQuantityChange={(
          dishId,
          quantity
        ) => {
          void modifyCart(() =>
            updateCartItem(
              webToken,
              dishId,
              quantity
            )
          );
        }}

        onRemove={(dishId) => {
          void modifyCart(() =>
            removeCartItem(
              webToken,
              dishId
            )
          );
        }}

        onClear={() => {
          void modifyCart(() =>
            clearCart(webToken)
          );
        }}

        onCheckout={() => {
          void sendMessage("Checkout");
        }}
      />

      {ordersOpen && (
        <OrderPanel
          webToken={webToken}

          disabled={busy}

          onClose={() => {
            setOrdersOpen(false);
          }}

          onTrack={(orderId) => {
            setOrdersOpen(false);

            void sendMessage(
              `Track order ${orderId}`
            );
          }}

          onCancel={(orderId) => {
            setOrdersOpen(false);

            void sendMessage(
              `Cancel order ${orderId}`
            );
          }}
        />
      )}
    </div>
  );
}