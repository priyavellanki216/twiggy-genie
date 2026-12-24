import { apiRequest } from "./client";

import type {
  ChatMessage,
} from "../types/chat";

export interface ConversationSummary {
  id: string;

  title: string | null;

  createdAt: string;

  updatedAt: string;

  messageCount: number;
}

export interface ConversationList {
  conversations: ConversationSummary[];

  count: number;

  hasMore: boolean;

  nextCursor?: string | null;
}

interface StoredMessage {
  id: string;

  role: string;

  content: string;

  createdAt: string;
}

interface StoredMessageList {
  messages: StoredMessage[];

  count: number;

  hasMore: boolean;

  nextCursor?: string | null;
}

export interface ConversationMessages {
  messages: ChatMessage[];

  count: number;

  hasMore: boolean;

  nextCursor?: string | null;
}

// Retrieve conversations belonging to the
// authenticated web customer.
export function getConversations(
  webToken: string,
  cursor?: string
): Promise<ConversationList> {
  const params = new URLSearchParams();

  params.set("limit", "20");

  if (cursor) {
    params.set("cursor", cursor);
  }

  return apiRequest<ConversationList>(
    `/conversations?${params.toString()}`,
    {
      token: webToken,
    }
  );
}

// Retrieve customer-visible conversation messages.
// Historical approvals are never restored.
export async function getConversationMessages(
  webToken: string,
  conversationId: string
): Promise<ConversationMessages> {
  const result =
    await apiRequest<StoredMessageList>(
      `/conversations/${encodeURIComponent(
        conversationId
      )}/messages?limit=20`,
      {
        token: webToken,
      }
    );

  const messages: ChatMessage[] = [];

  for (const item of result.messages) {
    const role = item.role.toLowerCase();

    if (
      role !== "user" &&
      role !== "assistant"
    ) {
      continue;
    }

    messages.push({
      id: item.id,
      role,
      content: item.content,
      createdAt: item.createdAt,
    });
  }

  return {
    messages,

    count: messages.length,

    hasMore: result.hasMore,

    ...(result.nextCursor
      ? {
          nextCursor: result.nextCursor,
        }
      : {}),
  };
}