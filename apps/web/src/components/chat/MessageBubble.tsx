import {
  CircleAlert,
  Sparkles,
  TriangleAlert,
} from "lucide-react";

import ReactMarkdown from "react-markdown";

import ToolActivity from "./ToolActivity";

import type {
  ChatMessage,
  ToolExecution,
} from "../../types/chat";

interface MessageBubbleProps {
  message: ChatMessage;
}

function formatMessageTime(
  createdAt: string
): string {
  const date = new Date(createdAt);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MessageBubble({
  message,
}: MessageBubbleProps) {
  const isCustomer = message.role === "user";

  const activities: ToolExecution[] =
    message.tools?.map((tool) => ({
      toolName: tool.toolName,

      state: tool.success
        ? "COMPLETED"
        : "FAILED",

      latencyMs: tool.latencyMs,
    })) ?? [];

  const isError =
    message.status === "ERROR";

  const isUncertain =
    message.status === "OUTCOME_UNCERTAIN";

  if (isCustomer) {
    return (
      <article className="message-row customer-message-row">
        <div className="customer-message">
          <p>{message.content}</p>

          <time dateTime={message.createdAt}>
            {formatMessageTime(message.createdAt)}
          </time>
        </div>
      </article>
    );
  }

  return (
    <article className="message-row assistant-message-row">
      <div className="assistant-avatar">
        <Sparkles size={19} />
      </div>

      <div className="assistant-message-body">
        <div className="assistant-message-heading">
          <strong>Genie</strong>

          <time dateTime={message.createdAt}>
            {formatMessageTime(message.createdAt)}
          </time>
        </div>

        {activities.length > 0 && (
          <details className="completed-tool-details">
            <summary>
              {activities.length} tool
              {activities.length === 1 ? "" : "s"} used
            </summary>

            <ToolActivity
              activities={activities}
            />
          </details>
        )}

        {isError && (
          <div className="message-error-label">
            <CircleAlert size={16} />

            <span>Unable to complete this request</span>
          </div>
        )}

        {isUncertain && (
          <div className="message-warning-label">
            <TriangleAlert size={17} />

            <span>
              Check your order history before retrying.
            </span>
          </div>
        )}

        <div className="message-markdown">
          <ReactMarkdown
            skipHtml
            allowedElements={[
              "p",
              "strong",
              "em",
              "ul",
              "ol",
              "li",
              "br",
              "h1",
              "h2",
              "h3",
              "h4",
              "blockquote",
              "code",
              "pre",
              "hr",
            ]}
            unwrapDisallowed
          >
            {message.content}
          </ReactMarkdown>
        </div>

        {message.orderId && (
          <div className="message-order-reference">
            <span>Order reference</span>

            <code>{message.orderId}</code>
          </div>
        )}
      </div>
    </article>
  );
}