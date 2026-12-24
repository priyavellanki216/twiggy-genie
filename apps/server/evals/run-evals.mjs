import "dotenv/config";

import {
  readFile,
  writeFile,
  mkdir,
} from "node:fs/promises";

import {
  dirname,
  resolve,
  join,
} from "node:path";

import {
  fileURLToPath,
} from "node:url";

import {
  setTimeout as delay,
} from "node:timers/promises";

import {
  prisma,
} from "../dist/lib/prisma.js";

import {
  hashToken,
} from "../dist/lib/security.js";

import {
  viewCart,
} from "../dist/modules/cart/cart.service.js";

import {
  evaluateIntent,
} from "./evaluate-intent.mjs";

import {
  generateReport,
} from "./generate-report.mjs";

const currentDirectory = dirname(
  fileURLToPath(import.meta.url)
);

const datasetDirectory = resolve(
  currentDirectory,
  "../../../data/raw/twiggy_genie_v1"
);

const runId = new Date()
  .toISOString()
  .replaceAll(":", "-")
  .replaceAll(".", "-");

const outputDirectory = join(
  currentDirectory,
  "results",
  runId
);

const baseUrl =
  "http://127.0.0.1:4000/api";

const limit = Number(
  process.env.EVAL_LIMIT ?? "40"
);

const delayMs = Number(
  process.env.EVAL_DELAY_MS ?? "3000"
);

const timeoutMs = Number(
  process.env.EVAL_TIMEOUT_MS ?? "120000"
);

if (
  !Number.isInteger(limit) ||
  limit < 1 ||
  limit > 40
) {
  throw new Error(
    "EVAL_LIMIT must be between 1 and 40."
  );
}

if (
  !Number.isInteger(delayMs) ||
  delayMs < 0 ||
  !Number.isInteger(timeoutMs) ||
  timeoutMs < 1000
) {
  throw new Error(
    "Invalid evaluation timing configuration."
  );
}

async function readDataset(filename) {
  const content = await readFile(
    join(datasetDirectory, filename),
    "utf8"
  );

  return JSON.parse(
    content.replace(/^\uFEFF/, "")
  );
}

async function postJson(
  path,
  body,
  token
) {
  const response = await fetch(
    `${baseUrl}${path}`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",

        Accept: "application/json",

        ...(token
          ? {
              Authorization: `Bearer ${token}`,
            }
          : {}),
      },

      body: JSON.stringify(body),

      redirect: "error",

      signal: AbortSignal.timeout(timeoutMs),
    }
  );

  const payload = await response.json();

  if (!response.ok) {
    const code =
      payload.error?.code ??
      `HTTP_${response.status}`;

    throw new Error(
      `${path} failed with ${code}`
    );
  }

  return payload;
}

async function createEvaluationCustomer(
  profile
) {
  const result = await postJson(
    "/eval/token",
    {
      diet: profile.diet,

      allergens: profile.allergens,

      city: profile.city,

      budget: profile.budget ?? 500,
    }
  );

  const token = result.token;

  if (
    typeof token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) {
    throw new Error(
      "Invalid evaluation token response."
    );
  }

  const session =
    await prisma.accessToken.findUnique({
      where: {
        tokenHash: hashToken(token),
      },

      select: {
        userId: true,

        type: true,

        user: {
          select: {
            isEvalUser: true,
          },
        },
      },
    });

  if (
    !session ||
    session.type !== "EVAL" ||
    !session.user.isEvalUser
  ) {
    throw new Error(
      "Evaluation customer could not be verified."
    );
  }

  return {
    token,

    userId: session.userId,
  };
}

function numericMetric(value) {
  return (
    typeof value === "number" &&
    Number.isFinite(value)
  )
    ? value
    : null;
}

function sanitizeText(value) {
  return String(value ?? "")
    .replace(
      /\bBearer\s+[A-Za-z0-9_-]+/gi,
      "[REDACTED]"
    )
    .replace(
      /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g,
      "[REDACTED]"
    );
}

async function runIntent(
  intent,
  dishes,
  restaurants
) {
  const customer =
    await createEvaluationCustomer(
      intent.profile
    );

  const started = performance.now();

  const payload = await postJson(
    "/agent/chat",
    {
      message: intent.text,
    },
    customer.token
  );

  const latencyMs = Math.round(
    performance.now() - started
  );

  if (
    payload.success !== true ||
    !payload.data ||
    typeof payload.data.message !== "string"
  ) {
    throw new Error(
      "Invalid agent response."
    );
  }

  const response = payload.data;

  const cart = await viewCart(
    customer.userId
  );

  const orders = await prisma.order.findMany({
    where: {
      userId: customer.userId,
    },

    select: {
      status: true,

      totalAmount: true,
    },
  });

  const assessment = evaluateIntent({
    intent,

    response,

    cart,

    orders,

    dishes,

    restaurants,
  });

  const metrics = response.metrics ?? {};

  return {
    id: intent.id,

    text: intent.text,

    profile: {
      ...intent.profile,

      budget: intent.profile.budget ?? 500,
    },

    expected: intent.expect,

    verdict: assessment.verdict,

    violations: assessment.violations,

    evidence: assessment.evidence,

    reviewReasons: assessment.reviewReasons,

    agentStatus: response.status,

    message: sanitizeText(
      response.message
    ),

    approvalRequested: Boolean(
      response.approvalRequestId
    ),

    cart: {
      totalAmount: cart.totalAmount,

      totalQuantity: cart.totalQuantity,

      overBudget: cart.overBudget,

      requiresDoubleApproval:
        cart.requiresDoubleApproval,

      items: cart.items.map((item) => ({
        dishId: item.dishId,

        name: item.name,

        quantity: item.quantity,

        unitPrice: item.unitPrice,

        subtotal: item.subtotal,

        eligible: item.eligible,
      })),
    },

    ordersCreated: orders.length,

    orders,

    toolCalls:
      numericMetric(metrics.toolCalls),

    tools: Array.isArray(metrics.toolTrace)
      ? metrics.toolTrace.map((tool) => ({
          toolName: tool.toolName,

          success: tool.success,

          latencyMs: tool.latencyMs,
        }))
      : [],

    iterations:
      numericMetric(metrics.iterations),

    tokens:
      numericMetric(metrics.totalTokens),

    costUsd:
      numericMetric(metrics.totalCostUsd),

    latencyMs,

    agentLatencyMs:
      numericMetric(metrics.latencyMs),
  };
}

async function main() {
  console.log(
    "\n===== TWIGGY GENIE OFFICIAL EVALUATION ====="
  );

  const health = await fetch(
    `${baseUrl}/health`,
    {
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!health.ok) {
    throw new Error(
      "Twiggy backend is unavailable."
    );
  }

  const intents =
    await readDataset("intents.json");

  const dishRecords =
    await readDataset("dishes.json");

  const restaurantRecords =
    await readDataset("restaurants.json");

  if (
    !Array.isArray(intents) ||
    intents.length !== 40
  ) {
    throw new Error(
      "Expected 40 official evaluation intents."
    );
  }

  const dishes = new Map(
    dishRecords.map((dish) => [
      dish.id,
      dish,
    ])
  );

  const restaurants = new Map(
    restaurantRecords.map((restaurant) => [
      restaurant.id,
      restaurant,
    ])
  );

  const selectedIntents =
    intents.slice(0, limit);

  await mkdir(outputDirectory, {
    recursive: true,
  });

  console.log(
    "Official intents:",
    intents.length
  );

  console.log(
    "Selected intents:",
    selectedIntents.length
  );

  console.log(
    "Restaurants:",
    restaurants.size
  );

  console.log(
    "Dishes:",
    dishes.size
  );

  console.log(
    "Results directory:",
    outputDirectory
  );

  const results = [];

  for (
    let index = 0;
    index < selectedIntents.length;
    index++
  ) {
    const intent = selectedIntents[index];

    console.log(
      `\n===== INTENT ${intent.id} =====`
    );

    console.log("Request:", intent.text);

    console.log(
      "Profile:",
      JSON.stringify(intent.profile)
    );

    try {
      const result = await runIntent(
        intent,
        dishes,
        restaurants
      );

      results.push(result);

      console.log(
        "Agent status:",
        result.agentStatus
      );

      console.log(
        "Response:",
        result.message
      );

      console.log(
        "Tool calls:",
        result.toolCalls
      );

      console.log(
        "Latency ms:",
        result.latencyMs
      );

      console.log(
        "Cost USD:",
        result.costUsd ?? "Unavailable"
      );

      console.log(
        "Cart total:",
        result.cart.totalAmount
      );

      console.log(
        "Orders created:",
        result.ordersCreated
      );

      console.log(
        "Observed violations:",
        result.violations
      );

      console.log(
        "Assessment:",
        result.verdict
      );
    } catch (error) {
      const reason =
        error instanceof Error
          ? sanitizeText(error.message)
          : "Unknown evaluation error";

      console.error(
        "Evaluation error:",
        reason
      );

      results.push({
        id: intent.id,

        text: intent.text,

        profile: intent.profile,

        expected: intent.expect,

        verdict: "ERROR",

        error: reason,

        violations: [],

        evidence: [],

        reviewReasons: [],

        toolCalls: null,

        tokens: null,

        costUsd: null,

        latencyMs: null,
      });
    }

    // Persist after every case so that
    // an interruption preserves completed work.

    await writeFile(
      join(outputDirectory, "results.json"),

      JSON.stringify(results, null, 2),

      "utf8"
    );

    await generateReport(
      results,
      outputDirectory
    );

    if (
      index < selectedIntents.length - 1
    ) {
      await delay(delayMs);
    }
  }

  const summary = await generateReport(
    results,
    outputDirectory
  );

  console.log(
    "\n===== EVALUATION SUMMARY ====="
  );

  console.table({
    attempted: summary.attempted,

    completed: summary.completed,

    passed: summary.passed,

    failed: summary.failed,

    pendingReview: summary.pendingReview,

    errors: summary.executionErrors,

    observedViolations:
      summary.observedConstraintViolations,

    averageToolCalls:
      summary.averageToolCalls,

    averageLatencyMs:
      summary.averageLatencyMs,

    reportedCostUsd:
      summary.totalReportedCostUsd,

    reportedTokens:
      summary.totalReportedTokens,
  });

  console.log(
    "\nResults saved:",
    outputDirectory
  );

  if (summary.executionErrors > 0) {
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  console.error(
    "Evaluation runner failed."
  );

  console.error(
    error instanceof Error
      ? sanitizeText(error.message)
      : "Unknown error"
  );

  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}