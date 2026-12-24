import { z } from "zod";

import {
  getAgentConfig,
  isAllowedAgentTool,
} from "./agent.config.js";

import type {
  AgentMessage,
  AgentModelProvider,
  AgentModelRequest,
  AgentModelResponse,
  AgentToolCall,
} from "./agent.types.js";

// Controlled provider errors.
export class OpenRouterError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status?: number
  ) {
    super(message);

    this.name = "OpenRouterError";
  }
}

// Usage information for evaluation and monitoring.
export interface OpenRouterUsage {
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  costUsd: number | null;
  latencyMs: number;
}

export interface OpenRouterProviderOptions {
  onUsage?: (usage: OpenRouterUsage) => void;
}

// Validate provider configuration.
const openRouterConfigSchema = z.object({
  apiKey: z.string().trim().min(1),

  model: z.string().trim().min(1),

  timeoutMs: z.coerce
    .number()
    .int()
    .min(1000)
    .max(120000),
});

function getOpenRouterConfig() {
  const result = openRouterConfigSchema.safeParse({
    apiKey: process.env.OPENROUTER_API_KEY,

    model: process.env.OPENROUTER_MODEL,

    timeoutMs:
      process.env.OPENROUTER_TIMEOUT_MS ?? 45000,
  });

  if (!result.success) {
    throw new OpenRouterError(
      "INVALID_AI_CONFIGURATION",
      "AI provider configuration is missing or invalid."
    );
  }

  return result.data;
}

// Validate the OpenRouter response.
const providerResponseSchema = z.object({
  model: z.string().optional(),

  choices: z.array(
    z.object({
      finish_reason: z.string().nullable().optional(),

      message: z.object({
        content: z.string().nullable().optional(),

        tool_calls: z.array(
          z.object({
            id: z.string().min(1),

            type: z.literal("function"),

            function: z.object({
              name: z.string().min(1),

              arguments: z.string().max(20000),
            }),
          })
        ).optional(),
      }),
    })
  ).min(1),

  usage: z.object({
    prompt_tokens: z.number()
      .int()
      .nonnegative()
      .optional(),

    completion_tokens: z.number()
      .int()
      .nonnegative()
      .optional(),

    total_tokens: z.number()
      .int()
      .nonnegative()
      .optional(),

    cost: z.number()
      .nonnegative()
      .nullable()
      .optional(),
  }).nullable().optional(),
});

// Convert internal messages to provider messages.
function serializeMessage(
  message: AgentMessage
): Record<string, unknown> {
  if (message.role === "tool") {
    return {
      role: "tool",
      tool_call_id: message.toolCallId,
      content: message.content,
    };
  }

  if (message.role === "assistant") {
    if (
      message.toolCalls &&
      message.toolCalls.length > 0
    ) {
      return {
        role: "assistant",

        content: message.content || null,

        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,

          type: "function",

          function: {
            name: call.name,

            arguments: JSON.stringify(
              call.arguments
            ),
          },
        })),
      };
    }

    return {
      role: "assistant",
      content: message.content,
    };
  }

  return {
    role: message.role,
    content: message.content,
  };
}

// Reject malformed model-generated arguments.
function parseToolArguments(
  value: string
): Record<string, unknown> {
  let parsed: unknown;

  try {
    parsed = JSON.parse(value);
  } catch {
    throw new OpenRouterError(
      "INVALID_TOOL_ARGUMENTS",
      "The AI returned malformed tool arguments."
    );
  }

  if (
    parsed === null ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new OpenRouterError(
      "INVALID_TOOL_ARGUMENTS",
      "Tool arguments must be a JSON object."
    );
  }

  const forbiddenKeys = [
    "__proto__",
    "constructor",
    "prototype",
    "userId",
    "token",
    "tokenId",
    "authorization",
    "confirmationId",
    "secondApprovalId",
    "approvalRequestId",
  ];

  for (const key of Object.keys(parsed)) {
    if (
      forbiddenKeys.some(
        (forbidden) =>
          forbidden.toLowerCase() === key.toLowerCase()
      )
    ) {
      throw new OpenRouterError(
        "FORBIDDEN_TOOL_ARGUMENT",
        "The AI supplied a restricted argument."
      );
    }
  }

  return parsed as Record<string, unknown>;
}

// Permanent OpenRouter provider.
export class OpenRouterProvider
  implements AgentModelProvider {

  public readonly name = "openrouter";

  constructor(
    private readonly options:
      OpenRouterProviderOptions = {}
  ) {}

  async generate(
    request: AgentModelRequest
  ): Promise<AgentModelResponse> {
    const config = getOpenRouterConfig();

    const agentConfig = getAgentConfig();

    const started = performance.now();

    // Placement and cancellation remain controlled
    // exclusively by the approval handlers.
    const permittedTools = request.tools.filter(
      (tool) =>
        isAllowedAgentTool(tool.name) &&
        tool.name !== "place_order" &&
        tool.name !== "cancel_order"
    );

    const allowedNames = new Set<string>(
      permittedTools.map((tool) => tool.name)
    );

    const tools = permittedTools.map((tool) => ({
      type: "function",

      function: {
        name: tool.name,

        description: tool.description ?? "",

        parameters: tool.inputSchema,
      },
    }));

    const timeoutSignal = AbortSignal.timeout(
      config.timeoutMs
    );

    const signal = request.signal
      ? AbortSignal.any([
          request.signal,
          timeoutSignal,
        ])
      : timeoutSignal;

    let response: Response;

    try {
      response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",

          headers: {
            Authorization: `Bearer ${config.apiKey}`,

            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            model: config.model,

            messages: request.messages.map(
              serializeMessage
            ),

            ...(tools.length > 0
              ? {
                  tools,
                  tool_choice: "auto",
                }
              : {}),

            stream: false,
          }),

          redirect: "error",

          signal,
        }
      );
    } catch {
      if (request.signal?.aborted) {
        throw new OpenRouterError(
          "AI_REQUEST_CANCELLED",
          "The AI request was cancelled."
        );
      }

      if (timeoutSignal.aborted) {
        throw new OpenRouterError(
          "AI_TIMEOUT",
          "The AI provider took too long to respond."
        );
      }

      throw new OpenRouterError(
        "AI_CONNECTION_FAILED",
        "Unable to connect to the AI provider."
      );
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new OpenRouterError(
          "AI_RATE_LIMITED",
          "The AI service is temporarily rate limited.",
          429
        );
      }

      if (
        response.status === 401 ||
        response.status === 403
      ) {
        throw new OpenRouterError(
          "AI_AUTHENTICATION_FAILED",
          "AI provider authentication failed.",
          response.status
        );
      }

      if (response.status === 402) {
        throw new OpenRouterError(
          "AI_CREDITS_UNAVAILABLE",
          "The AI provider has insufficient credits.",
          402
        );
      }

      throw new OpenRouterError(
        "AI_PROVIDER_ERROR",
        "The AI provider could not process the request.",
        response.status
      );
    }

        let rawResponse: unknown;

    try {
      rawResponse = await response.json();
    } catch {
      console.warn(
        "[OpenRouter] Unreadable JSON response",
        {
          status: response.status,

          contentType:
            response.headers.get(
              "content-type"
            ),
        }
      );

      throw new OpenRouterError(
        "INVALID_AI_RESPONSE",
        "The AI provider returned an unreadable response."
      );
    }

    const providerFailure = z.object({
      error: z.object({
        code: z.union([
          z.string(),
          z.number(),
        ]).optional(),
      }),
    }).safeParse(rawResponse);

    if (providerFailure.success) {
      console.warn(
        "[OpenRouter] Provider error envelope",
        {
          status: response.status,

          hasErrorCode:
            providerFailure.data.error.code !==
            undefined,
        }
      );

      throw new OpenRouterError(
        "AI_PROVIDER_ERROR",
        "The AI provider could not complete the request."
      );
    }

    const validated =
      providerResponseSchema.safeParse(
        rawResponse
      );

    if (!validated.success) {
      console.warn(
        "[OpenRouter] Response validation failed",
        validated.error.issues
          .slice(0, 5)
          .map((issue) => ({
            path: issue.path.join("."),

            code: issue.code,
          }))
      );

      throw new OpenRouterError(
        "INVALID_AI_RESPONSE",
        "The AI response failed validation."
      );
    }

    const result = validated.data;

    // Record real values reported by the provider.
    this.options.onUsage?.({
      model: result.model ?? config.model,

      promptTokens:
        result.usage?.prompt_tokens ?? null,

      completionTokens:
        result.usage?.completion_tokens ?? null,

      totalTokens:
        result.usage?.total_tokens ?? null,

      costUsd:
        result.usage?.cost ?? null,

      latencyMs: Math.round(
        performance.now() - started
      ),
    });

    const choice = result.choices[0];

    if (!choice) {
      throw new OpenRouterError(
        "EMPTY_AI_RESPONSE",
        "The AI provider returned no response."
      );
    }

    if (
      choice.finish_reason === "length" ||
      choice.finish_reason === "content_filter" ||
      choice.finish_reason === "error"
    ) {
      throw new OpenRouterError(
        "INCOMPLETE_AI_RESPONSE",
        "The AI response could not be completed."
      );
    }

    const message = choice.message;

    const requestedCalls = message.tool_calls ?? [];

    if (requestedCalls.length > 0) {
      if (
        requestedCalls.length >
        agentConfig.maxToolCalls
      ) {
        throw new OpenRouterError(
          "AI_TOOL_LIMIT_EXCEEDED",
          "Too many tools were requested."
        );
      }

      const seenIds = new Set<string>();

      const toolCalls: AgentToolCall[] = [];

      for (const call of requestedCalls) {
        const name = call.function.name;

        if (
          !isAllowedAgentTool(name) ||
          !allowedNames.has(name) ||
          name === "place_order" ||
          name === "cancel_order"
        ) {
          throw new OpenRouterError(
            "UNAUTHORIZED_AI_TOOL",
            "The AI requested an unauthorized tool."
          );
        }

        if (seenIds.has(call.id)) {
          throw new OpenRouterError(
            "DUPLICATE_TOOL_CALL",
            "Duplicate tool call detected."
          );
        }

        seenIds.add(call.id);

        const args = parseToolArguments(
          call.function.arguments
        );

        toolCalls.push({
          id: call.id,
          name,
          arguments: args,
        });
      }

      return {
        type: "tool_calls",
        toolCalls,
      };
    }

    const content = message.content?.trim();

    if (!content) {
      throw new OpenRouterError(
        "EMPTY_AI_MESSAGE",
        "The AI returned an empty message."
      );
    }

    return {
      type: "message",
      content,
    };
  }
}