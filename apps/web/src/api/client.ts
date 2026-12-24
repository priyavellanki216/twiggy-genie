export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "/api"
).replace(/\/+$/, "");

export class ApiError extends Error {
  readonly code: string;

  readonly status: number;

  constructor(
    code: string,
    message: string,
    status: number
  ) {
    super(message);

    this.name = "ApiError";

    this.code = code;

    this.status = status;
  }
}

interface ApiOptions {
  method?:
    | "GET"
    | "POST"
    | "PATCH"
    | "PUT"
    | "DELETE";

  token?: string;

  body?: unknown;

  signal?: AbortSignal;
}

interface ApiEnvelope<T> {
  success: boolean;

  data?: T;

  message?: string;

  error?: {
    code?: string;

    message?: string;
  };
}

export async function apiRequest<T>(
  path: string,
  options: ApiOptions = {}
): Promise<T> {
  const headers = new Headers();

  headers.set(
    "Accept",
    "application/json"
  );

  if (options.token) {
    headers.set(
      "Authorization",
      `Bearer ${options.token}`
    );
  }

  if (options.body !== undefined) {
    headers.set(
      "Content-Type",
      "application/json"
    );
  }

  let response: Response;

  try {
    response = await fetch(
      `${API_BASE_URL}${path}`,
      {
        method: options.method ?? "GET",

        headers,

        redirect: "error",

        cache: "no-store",

        ...(options.body !== undefined
          ? {
              body: JSON.stringify(
                options.body
              ),
            }
          : {}),

        ...(options.signal
          ? {
              signal: options.signal,
            }
          : {}),
      }
    );
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }

    throw new ApiError(
      "NETWORK_ERROR",
      "Unable to connect to Twiggy Genie.",
      0
    );
  }

  let payload: ApiEnvelope<T>;

  try {
    payload = await response.json();
  } catch {
    throw new ApiError(
      "INVALID_RESPONSE",
      "The server returned an unreadable response.",
      response.status
    );
  }

  if (
    !response.ok ||
    payload.success !== true
  ) {
    throw new ApiError(
      payload.error?.code ?? "REQUEST_FAILED",

      payload.error?.message ??
        "The request could not be completed.",

      response.status
    );
  }

  return payload.data as T;
}