import test from "node:test";
import assert from "node:assert/strict";

import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

const BASE_URL = "http://127.0.0.1:4000";

const MCP_URL = new URL("/mcp", BASE_URL);

async function createEvaluationToken() {
  const response = await fetch(
    `${BASE_URL}/api/eval/token`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      }),
      signal: AbortSignal.timeout(10000),
    }
  );

  assert.ok(
    response.ok,
    `Evaluation token request failed: ${response.status}`
  );

  const result = await response.json();

  assert.deepEqual(Object.keys(result), ["token"]);
  assert.equal(typeof result.token, "string");
  assert.equal(result.token.length, 43);

  return result.token;
}

function createClient() {
  return new Client({
    name: "twiggy-genie-integration-client",
    version: "1.0.0",
  });
}

function createTransport(token) {
  return new StreamableHTTPClientTransport(
    MCP_URL,
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    }
  );
}

test(
  "Official evaluation token connects to Twiggy MCP server",
  { timeout: 30000 },
  async () => {
    const token = await createEvaluationToken();

    const client = createClient();
    const transport = createTransport(token);

    try {
      await client.connect(transport);

      const serverInfo = client.getServerVersion();

      assert.ok(serverInfo);
      assert.equal(serverInfo.name, "twiggy-genie");
      assert.equal(serverInfo.version, "1.0.0");

      console.log("MCP connection successful");
      console.log("Server name:", serverInfo.name);
      console.log("Server version:", serverInfo.version);

    } finally {
      await client.close();
    }
  }
);

test(
  "Authenticated MCP server responds to ping",
  { timeout: 30000 },
  async () => {
    const token = await createEvaluationToken();

    const client = createClient();
    const transport = createTransport(token);

    try {
      await client.connect(transport);

      const result = await client.ping({
        timeout: 5000,
      });

      assert.ok(result);

      console.log("MCP ping successful");

    } finally {
      await client.close();
    }
  }
);

test(
  "MCP endpoint rejects anonymous requests",
  async () => {
    const response = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
      signal: AbortSignal.timeout(10000),
    });

    assert.equal(response.status, 401);

    const result = await response.json();

    assert.equal(
      result.error.code,
      "MCP_AUTH_REQUIRED"
    );
  }
);

test(
  "MCP endpoint rejects an unknown bearer token",
  async () => {
    const response = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${"A".repeat(43)}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
      signal: AbortSignal.timeout(10000),
    });

    assert.equal(response.status, 401);

    const result = await response.json();

    assert.equal(
      result.error.code,
      "INVALID_MCP_TOKEN"
    );
  }
);