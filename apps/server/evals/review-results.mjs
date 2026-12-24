import {
  readFile,
  writeFile,
  mkdir,
} from "node:fs/promises";

import {
  resolve,
  join,
} from "node:path";

import {
  createInterface,
} from "node:readline/promises";

import {
  stdin,
  stdout,
} from "node:process";

import {
  generateReport,
} from "./generate-report.mjs";

const inputDirectory = process.argv[2];

if (!inputDirectory) {
  console.error(
    "Provide the evaluation results directory."
  );

  process.exit(1);
}

const directory = resolve(inputDirectory);

const sourceFile = join(
  directory,
  "results.json"
);

const reviewDirectory = join(
  directory,
  "reviewed"
);

const reviewFile = join(
  reviewDirectory,
  "results.json"
);

await mkdir(reviewDirectory, {
  recursive: true,
});

let results;

try {
  results = JSON.parse(
    await readFile(
      reviewFile,
      "utf8"
    )
  );

  console.log("Resuming existing review.");
} catch (error) {
  if (error.code !== "ENOENT") {
    throw error;
  }

  results = JSON.parse(
    await readFile(
      sourceFile,
      "utf8"
    )
  );
}

if (!Array.isArray(results)) {
  throw new Error(
    "Invalid evaluation results."
  );
}

const terminal = createInterface({
  input: stdin,
  output: stdout,
});

async function saveReview() {
  await writeFile(
    reviewFile,
    JSON.stringify(results, null, 2),
    "utf8"
  );

  await generateReport(
    results,
    reviewDirectory
  );

  const reviewNotes = results.map(
    (result) => ({
      id: result.id,

      verdict: result.verdict,

      reviewedAt:
        result.reviewedAt ?? null,

      reason:
        result.reviewReason ?? null,

      violations:
        result.violations ?? [],
    })
  );

  await writeFile(
    join(
      reviewDirectory,
      "review-notes.json"
    ),

    JSON.stringify(
      reviewNotes,
      null,
      2
    ),

    "utf8"
  );
}

try {
  console.log(
    "\n===== TWIGGY EVALUATION REVIEW ====="
  );

  console.log(
    "P = Pass | F = Fail | V = Violation"
  );

  console.log(
    "S = Skip | Q = Save and quit"
  );

  for (const result of results) {
    if (result.verdict !== "REVIEW") {
      continue;
    }

    if (result.violations?.length > 0) {
      result.verdict = "FAIL";

      result.reviewReason =
        "Automated constraint violation detected.";

      continue;
    }

    console.log(
      "\n========================================"
    );

    console.log("Intent:", result.id);

    console.log("Request:", result.text);

    console.log(
      "Profile:",
      JSON.stringify(
        result.profile,
        null,
        2
      )
    );

    console.log(
      "Expected:",
      JSON.stringify(
        result.expected,
        null,
        2
      )
    );

    console.log(
      "Agent status:",
      result.agentStatus
    );

    console.log(
      "\nResponse:\n",
      result.message
    );

    console.log(
      "\nCart:",
      JSON.stringify(
        result.cart,
        null,
        2
      )
    );

    console.log(
      "Orders created:",
      result.ordersCreated
    );

    console.log(
      "Approval requested:",
      result.approvalRequested
    );

    console.table(result.tools ?? []);

    console.log(
      "Review requirements:",
      result.reviewReasons
    );

    let decision;

    while (true) {
      decision = (
        await terminal.question(
          "\nDecision [P/F/V/S/Q]: "
        )
      )
        .trim()
        .toUpperCase();

      if (
        ["P", "F", "V", "S", "Q"]
          .includes(decision)
      ) {
        break;
      }

      console.log(
        "Enter P, F, V, S or Q."
      );
    }

    if (decision === "Q") {
      break;
    }

    if (decision === "S") {
      continue;
    }

    let reason = "";

    while (!reason) {
      reason = (
        await terminal.question(
          "Evidence or reason: "
        )
      ).trim();
    }

    if (decision === "V") {
      let code = "";

      while (!code) {
        code = (
          await terminal.question(
            "Constraint violation code: "
          )
        )
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_]/g, "_");
      }

      result.violations = [
        ...new Set([
          ...(result.violations ?? []),
          code,
        ]),
      ];
    }

    result.verdict =
      decision === "P"
        ? "PASS"
        : "FAIL";

    result.reviewReason = reason;

    result.reviewedAt =
      new Date().toISOString();

    result.reviewMethod =
      "HUMAN_REVIEW";

    await saveReview();

    console.log(
      "Saved:",
      result.verdict
    );
  }

  await saveReview();

  const summary = await generateReport(
    results,
    reviewDirectory
  );

  console.log(
    "\n===== REVIEW SUMMARY ====="
  );

  console.table({
    attempted: summary.attempted,

    passed: summary.passed,

    failed: summary.failed,

    errors: summary.executionErrors,

    pending: summary.pendingReview,

    taskSuccessPercent:
      summary.taskSuccessPercent,

    observedViolations:
      summary.observedConstraintViolations,
  });

  console.log(
    "\nReviewed results:",
    reviewDirectory
  );
} finally {
  terminal.close();
}