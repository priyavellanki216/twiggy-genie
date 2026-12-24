import {
  writeFile,
} from "node:fs/promises";

import {
  join,
} from "node:path";

function average(values) {
  if (values.length === 0) {
    return null;
  }

  return (
    values.reduce(
      (sum, value) => sum + value,
      0
    ) / values.length
  );
}

function formatNumber(value, digits = 2) {
  return value === null
    ? "Unavailable"
    : value.toFixed(digits);
}

function escapeCell(value) {
  return String(value ?? "")
    .replaceAll("|", "\\|")
    .replace(/\r?\n/g, " ");
}

export async function generateReport(
  results,
  directory
) {
  const total = results.length;

  const passed = results.filter(
    (result) => result.verdict === "PASS"
  ).length;

  const failed = results.filter(
    (result) => result.verdict === "FAIL"
  ).length;

  const review = results.filter(
    (result) => result.verdict === "REVIEW"
  ).length;

  const errors = results.filter(
    (result) => result.verdict === "ERROR"
  ).length;

  const completed = results.filter(
    (result) => result.verdict !== "ERROR"
  );

  const violatingCases = results.filter(
    (result) => result.violations.length > 0
  ).length;

  const violationCount = results.reduce(
    (sum, result) =>
      sum + result.violations.length,
    0
  );

  const violationBreakdown = {};

  for (const result of results) {
    for (const violation of result.violations) {
      violationBreakdown[violation] =
        (violationBreakdown[violation] ?? 0) + 1;
    }
  }

  const latencies = completed
    .map((result) => result.latencyMs)
    .filter(Number.isFinite);

  const toolCalls = completed
    .map((result) => result.toolCalls)
    .filter(Number.isFinite);

  const costs = completed
    .map((result) => result.costUsd)
    .filter(Number.isFinite);

  const tokens = completed
    .map((result) => result.tokens)
    .filter(Number.isFinite);

  const totalReportedCost =
    costs.length > 0
      ? costs.reduce(
          (sum, cost) => sum + cost,
          0
        )
      : null;

  const totalReportedTokens =
    tokens.length > 0
      ? tokens.reduce(
          (sum, count) => sum + count,
          0
        )
      : null;

  const summary = {
    generatedAt: new Date().toISOString(),

    attempted: total,

    completed: completed.length,

    passed,

    failed,

    pendingReview: review,

    executionErrors: errors,

    taskSuccessPercent:
      total > 0 && review === 0
        ? Number(
            ((passed / total) * 100)
              .toFixed(2)
          )
        : null,

    confirmedSuccessPercent:
      total > 0
        ? Number(
            ((passed / total) * 100)
              .toFixed(2)
          )
        : null,

    casesWithObservedViolations:
      violatingCases,

    observedConstraintViolations:
      violationCount,

    violationBreakdown,

    averageToolCalls:
      average(toolCalls),

    averageLatencyMs:
      average(latencies),

    totalReportedCostUsd:
      totalReportedCost,

    averageReportedCostUsd:
      average(costs),

    costCoverage:
      costs.length,

    totalReportedTokens,

    tokenCoverage:
      tokens.length,
  };

  const lines = [
    "# Twiggy Genie evaluation report",

    "",

    `Generated ${summary.generatedAt}`,

    "",

    "## Results",

    "",

    "| Metric | Result |",

    "|---|---:|",

    `| Attempted intents | ${total} |`,

    `| Completed API evaluations | ${completed.length} |`,

    `| Passed | ${passed} |`,

    `| Failed | ${failed} |`,

    `| Pending human review | ${review} |`,

    `| Execution errors | ${errors} |`,

    `| Task success | ${
      summary.taskSuccessPercent === null
        ? "Pending review"
        : `${summary.taskSuccessPercent}%`
    } |`,

    `| Cases with observed violations | ${violatingCases} |`,

    `| Observed constraint violations | ${violationCount} |`,

    `| Average tool calls | ${
      formatNumber(summary.averageToolCalls)
    } |`,

    `| Average chat latency | ${
      formatNumber(summary.averageLatencyMs)
    } ms |`,

    `| Reported total cost USD | ${
      formatNumber(totalReportedCost, 8)
    } |`,

    `| Average reported cost USD | ${
      formatNumber(
        summary.averageReportedCostUsd,
        8
      )
    } |`,

    `| Cost coverage | ${
      costs.length
    }/${completed.length} |`,

    `| Reported tokens | ${
      totalReportedTokens ?? "Unavailable"
    } |`,

    "",

    "## Individual results",

    "",

    "| ID | Intent | Verdict | Tools | Latency ms | Cost USD | Violations |",

    "|---:|---|---|---:|---:|---:|---|",
  ];

  for (const result of results) {
    lines.push(
      `| ${result.id} ` +
      `| ${escapeCell(result.text)} ` +
      `| ${result.verdict} ` +
      `| ${result.toolCalls ?? "N/A"} ` +
      `| ${result.latencyMs ?? "N/A"} ` +
      `| ${
        result.costUsd === null
          ? "N/A"
          : result.costUsd.toFixed(8)
      } ` +
      `| ${
        escapeCell(
          result.violations.join(", ")
        ) || "—"
      } |`
    );
  }

  lines.push(
    "",

    "## Methodology",

    "",

    "- Each intent uses a fresh evaluation customer.",

    "- Original dataset prompts are sent unchanged.",

    "- Profiles without a budget use ₹500.",

    "- Latency measures the chat HTTP request and response.",

    "- Tool calls and cost come from agent execution metrics.",

    "- Missing cost information remains unavailable.",

    "- Database observations cover cart contents and order creation.",

    "- Recommendations, refusals and conversational appropriateness require semantic review.",

    "- This initial evaluation sends no affirmative checkout approvals.",

    "- A separate multi-turn test is required to demonstrate double approval.",

    "- Execution errors count against final task success.",

    ""
  );

  await writeFile(
    join(directory, "summary.json"),
    JSON.stringify(summary, null, 2),
    "utf8"
  );

  await writeFile(
    join(directory, "REPORT.md"),
    lines.join("\n"),
    "utf8"
  );

  return summary;
}