import { apiRequest } from "./client";

import type {
  AuthResult,
  SignupInput,
  LoginInput,
  McpTokenResult,
} from "../types/commerce";

export function signup(
  input: SignupInput
): Promise<AuthResult> {
  return apiRequest<AuthResult>(
    "/auth/signup",
    {
      method: "POST",

      body: input,
    }
  );
}

export function login(
  input: LoginInput
): Promise<AuthResult> {
  return apiRequest<AuthResult>(
    "/auth/login",
    {
      method: "POST",

      body: input,
    }
  );
}

export function issueMcpToken(
  webToken: string
): Promise<McpTokenResult> {
  return apiRequest<McpTokenResult>(
    "/auth/mcp-token",
    {
      method: "POST",

      token: webToken,

      body: {},
    }
  );
}

export function revokeMcpToken(
  webToken: string,
  tokenId: string
): Promise<void> {
  return apiRequest<void>(
    `/auth/mcp-token/${encodeURIComponent(tokenId)}`,
    {
      method: "DELETE",

      token: webToken,
    }
  );
}

export function logout(
  webToken: string
): Promise<void> {
  return apiRequest<void>(
    "/auth/logout",
    {
      method: "POST",

      token: webToken,

      body: {},
    }
  );
}