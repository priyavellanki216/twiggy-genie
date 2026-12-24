import {
  API_BASE_URL,
  ApiError,
  apiRequest,
} from "./client";

import type {
  ChatRequest,
  ChatResult,
  StreamCallbacks,
  ToolName,
  ToolTrace,
} from "../types/chat";

export function sendChatMessage(
  mcpToken: string,
  input: ChatRequest
): Promise<ChatResult> {
  return apiRequest<ChatResult>(
    "/agent/chat",
    {
      method: "POST",

      token: mcpToken,

      body: input,
    }
  );
}

interface StreamEvent {
  event: string;
  data: Record<string, unknown>;
}

function parseStreamEvent(
  block: string
): StreamEvent | null {
  const lines = block.split("\n");

  let event = "";

  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith(":")) {
      continue;
    }

    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    }

    if (line.startsWith("data:")) {
      dataLines.push(
        line.slice(5).trimStart()
      );
    }
  }

  if (!event || dataLines.length === 0) {
    return null;
  }

  let data: unknown;

  try {
    data = JSON.parse(
      dataLines.join("\n")
    );
  } catch {
    throw new ApiError(
      "INVALID_STREAM_EVENT",
      "An invalid chat event was received.",
      0
    );
  }

  if (
    typeof data !== "object" ||
    data === null ||
    Array.isArray(data)
  ) {
    throw new ApiError(
      "INVALID_STREAM_DATA",
      "The chat event contains invalid data.",
      0
    );
  }

  return {
    event,

    data: data as Record<string, unknown>,
  };
}

export async function streamChatMessage(
  mcpToken: string,
  input: ChatRequest,
  callbacks: StreamCallbacks = {},
  signal?: AbortSignal
): Promise<ChatResult> {
  const response = await fetch(
    `${API_BASE_URL}/agent/chat/stream`,
    {
      method: "POST",

      headers: {
        Authorization: `Bearer ${mcpToken}`,

        "Content-Type": "application/json",

        Accept: "text/event-stream",
      },

      body: JSON.stringify(input),

      redirect: "error",

      cache: "no-store",

      ...(signal ? { signal } : {}),
    }
  );

  if (!response.ok) {
    const payload = await response
      .json()
      .catch(() => null);

    throw new ApiError(
      payload?.error?.code ??
        "CHAT_REQUEST_FAILED",

      payload?.error?.message ??
        "Unable to start the chat.",

      response.status
    );
  }

  const contentType = response.headers.get(
    "content-type"
  );

  if (
    !response.body ||
    !contentType?.includes("text/event-stream")
  ) {
    throw new ApiError(
      "STREAM_UNAVAILABLE",
      "The chat stream is unavailable.",
      response.status
    );
  }

  const reader = response.body.getReader();

  const decoder = new TextDecoder();

  let buffer = "";

  let finalResult: ChatResult | undefined;

  let completed = false;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        buffer += decoder.decode();
      } else {
        buffer += decoder.decode(value, {
          stream: true,
        });
      }

      buffer = buffer.replace(/\r\n/g, "\n");

      let separator = buffer.indexOf("\n\n");

      while (separator !== -1) {
        const block = buffer.slice(
          0,
          separator
        );

        buffer = buffer.slice(separator + 2);

        separator = buffer.indexOf("\n\n");

        const parsed = parseStreamEvent(
          block
        );

        if (!parsed) {
          continue;
        }

        const { event, data } = parsed;

        switch (event) {
          case "conversation": {
            if (
              typeof data.conversationId === "string"
            ) {
              callbacks.onConversation?.(
                data.conversationId
              );
            }

            break;
          }

          case "status": {
            if (typeof data.message === "string") {
              callbacks.onStatus?.(
                data.message
              );
            }

            break;
          }

          case "tool_start": {
            if (typeof data.toolName === "string") {
              callbacks.onToolStart?.(
                data.toolName as ToolName
              );
            }

            break;
          }

          case "tool_complete": {
            if (
              typeof data.toolName === "string" &&
              typeof data.success === "boolean" &&
              typeof data.latencyMs === "number"
            ) {
              const trace: ToolTrace = {
                toolName:
                  data.toolName as ToolName,

                success: data.success,

                latencyMs: data.latencyMs,

                ...(typeof data.errorCode === "string"
                  ? {
                      errorCode: data.errorCode,
                    }
                  : {}),
              };

              callbacks.onToolComplete?.(
                trace
              );
            }

            break;
          }

          case "result": {
            if (
              typeof data.conversationId !== "string" ||
              typeof data.message !== "string" ||
              typeof data.status !== "string" ||
              !Array.isArray(data.toolsUsed)
            ) {
              throw new ApiError(
                "INVALID_CHAT_RESULT",
                "The chat response could not be verified.",
                0
              );
            }

            finalResult =
              data as unknown as ChatResult;

            callbacks.onResult?.(
              finalResult
            );

            break;
          }

          case "error": {
            throw new ApiError(
              typeof data.code === "string"
                ? data.code
                : "CHAT_STREAM_ERROR",

              typeof data.message === "string"
                ? data.message
                : "The assistant encountered an error.",

              0
            );
          }

          case "done": {
            completed = data.completed === true;

            break;
          }
        }
      }

      if (done || completed) {
        break;
      }
    }

    if (!completed || !finalResult) {
      throw new ApiError(
        "INCOMPLETE_CHAT_STREAM",

        "The response was interrupted. Check your cart " +
          "or order history before repeating an action.",

        0
      );
    }

    return finalResult;
  } finally {
    await reader.cancel().catch(() => undefined);

    reader.releaseLock();
  }
}