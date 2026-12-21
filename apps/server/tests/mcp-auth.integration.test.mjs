import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { once } from "node:events";

import express from "express";

import app from "../dist/app.js";

import {
  requireMcpAuth,
} from "../dist/middleware/mcp-auth.middleware.js";

import { prisma } from "../dist/lib/prisma.js";

const testApp = express();

let server;
let baseUrl;

let customer;
let secondCustomer;

// This endpoint exists only inside the test process.
testApp.get(
  "/test/mcp-auth",
  requireMcpAuth,
  (_req, res) => {
    const auth = res.locals.mcpAuth;

    res.status(200).json({
      success: true,
      userId: auth.userId,
      tokenType: auth.tokenType,
    });
  }
);

// Reuse the real application routes.
testApp.use(app);

async function request(
  path,
  method = "GET",
  token,
  body
) {
  const headers = {};

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body:
      body === undefined
        ? undefined
        : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });

  return {
    status: response.status,
    body: await response.json(),
    challenge: response.headers.get("www-authenticate"),
  };
}

async function createCustomer() {
  const result = await request(
    "/api/auth/signup",
    "POST",
    undefined,
    {
      name: "MCP Integration Customer",
      email: `mcp-test-${randomUUID()}@example.com`,
      password: randomUUID(),
      profile: {
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      },
    }
  );

  assert.equal(result.body.success, true);

  return {
    userId: result.body.data.user.id,
    token: result.body.data.token,
  };
}

async function issueToken(owner) {
  const result = await request(
    "/api/auth/mcp-token",
    "POST",
    owner.token,
    {}
  );

  assert.equal(result.status, 201);
  assert.equal(result.body.success, true);

  return result.body.data;
}

async function revokeToken(owner, tokenId) {
  return request(
    `/api/auth/mcp-token/${tokenId}`,
    "DELETE",
    owner.token
  );
}

test.before(async () => {
  // Restrict database-changing tests to local development.
  const databaseUrl = new URL(process.env.DATABASE_URL);

  assert.equal(databaseUrl.hostname, "127.0.0.1");
  assert.equal(databaseUrl.port, "5433");
  assert.equal(databaseUrl.pathname, "/twiggy_genie");

  server = testApp.listen(0, "127.0.0.1");

  await once(server, "listening");

  const address = server.address();

  baseUrl = `http://127.0.0.1:${address.port}`;

  customer = await createCustomer();
  secondCustomer = await createCustomer();
});

test("Valid MCP token authenticates correct customer", async () => {
  const issued = await issueToken(customer);

  const result = await request(
    "/test/mcp-auth",
    "GET",
    issued.token
  );

  assert.equal(result.status, 200);
  assert.equal(result.body.userId, customer.userId);
  assert.equal(result.body.tokenType, "MCP");
});

test("Official evaluation token is accepted", async () => {
  const evaluation = await request(
    "/api/eval/token",
    "POST",
    undefined,
    {
      diet: "jain",
      allergens: ["peanut"],
      city: "Mumbai",
      budget: 500,
    }
  );

  assert.ok(evaluation.body.token);

  const result = await request(
    "/test/mcp-auth",
    "GET",
    evaluation.body.token
  );

  assert.equal(result.status, 200);
  assert.equal(result.body.tokenType, "EVAL");
  assert.ok(result.body.userId);
  assert.notEqual(result.body.userId, customer.userId);
});

test("Missing MCP token is rejected", async () => {
  const result = await request("/test/mcp-auth");

  assert.equal(result.status, 401);
  assert.equal(
    result.body.error.code,
    "MCP_AUTH_REQUIRED"
  );

  assert.match(result.challenge, /^Bearer/);
});

test("Malformed MCP token is rejected", async () => {
  const result = await request(
    "/test/mcp-auth",
    "GET",
    "invalid-token"
  );

  assert.equal(result.status, 401);
  assert.equal(
    result.body.error.code,
    "INVALID_MCP_TOKEN"
  );
});

test("Unknown MCP token is rejected", async () => {
  const unknownToken = randomBytes(32).toString("base64url");

  const result = await request(
    "/test/mcp-auth",
    "GET",
    unknownToken
  );

  assert.equal(result.status, 401);
  assert.equal(
    result.body.error.code,
    "INVALID_MCP_TOKEN"
  );
});

test("WEB token cannot authenticate to MCP", async () => {
  const result = await request(
    "/test/mcp-auth",
    "GET",
    customer.token
  );

  assert.equal(result.status, 401);
  assert.equal(
    result.body.error.code,
    "INVALID_MCP_TOKEN"
  );
});

test("Revoked MCP token is rejected", async () => {
  const issued = await issueToken(customer);

  const revoked = await revokeToken(
    customer,
    issued.tokenId
  );

  assert.equal(revoked.status, 200);

  const result = await request(
    "/test/mcp-auth",
    "GET",
    issued.token
  );

  assert.equal(result.status, 401);
  assert.equal(
    result.body.error.code,
    "INVALID_MCP_TOKEN"
  );
});

test("Revoking one MCP token preserves another", async () => {
  const first = await issueToken(customer);
  const second = await issueToken(customer);

  assert.notEqual(first.tokenId, second.tokenId);

  const revoked = await revokeToken(
    customer,
    first.tokenId
  );

  assert.equal(revoked.status, 200);

  const result = await request(
    "/test/mcp-auth",
    "GET",
    second.token
  );

  assert.equal(result.status, 200);
  assert.equal(result.body.userId, customer.userId);
});

test("Expired MCP token is rejected", async () => {
  const issued = await issueToken(customer);

  // Expire only this newly generated test token.
  const updated = await prisma.accessToken.updateMany({
    where: {
      id: issued.tokenId,
      userId: customer.userId,
      type: "MCP",
    },
    data: {
      createdAt: new Date(Date.now() - 120000),
      expiresAt: new Date(Date.now() - 60000),
    },
  });

  assert.equal(updated.count, 1);

  const result = await request(
    "/test/mcp-auth",
    "GET",
    issued.token
  );

  assert.equal(result.status, 401);
  assert.equal(
    result.body.error.code,
    "INVALID_MCP_TOKEN"
  );
});

test("Another customer cannot revoke MCP token", async () => {
  const issued = await issueToken(customer);

  const revoked = await revokeToken(
    secondCustomer,
    issued.tokenId
  );

  assert.equal(revoked.status, 404);

  assert.equal(
    revoked.body.error.code,
    "MCP_TOKEN_NOT_FOUND"
  );

  const result = await request(
    "/test/mcp-auth",
    "GET",
    issued.token
  );

  assert.equal(result.status, 200);
  assert.equal(result.body.userId, customer.userId);
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => {
      server.close(resolve);
    });
  }

  await prisma.$disconnect();
});