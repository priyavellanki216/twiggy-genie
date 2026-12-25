# Twiggy Genie — Multi-Turn Evaluation Report

Evaluation date — 25 December 2026

## 1. Objective

This evaluation extends the original first-turn assessment by
continuing supported customer conversations through selection,
cart modification, checkout approval and simulated purchase.

The evaluation uses all 40 official intent records supplied
with the assignment.

The catalogue contains 120 restaurants and 3,000 dishes across
six cities.

## 2. Recorded results

| Metric | Recorded result |
|---|---:|
| Official intent records | 40 |
| Completed executions | 40 |
| Automated passes | 34 |
| Automated failures | 0 |
| Cases requiring review | 6 |
| Execution errors | 0 |
| Automated task success | 85% |
| Multi-turn conversations | 28 |
| Verified simulated orders | 17 |
| Cases with observed constraint violations | 0 |
| Observed constraint violations | 0 |
| Average MCP tool calls per case | 2.8 |
| Average cumulative chat latency per case | 300.275 ms |
| Reported model tokens | 0 |
| Reported model cost | USD 0 |
| Tool metric coverage | 40/40 |
| Latency metric coverage | 40/40 |
| Cost metric coverage | 40/40 |

The automated success percentage uses all 40 attempted records
as the denominator.

```text
Automated task success = 34 / 40 × 100 = 85%
```

The six cases requiring review are excluded from the numerator.

Execution completion and task success are measured separately.

## 3. Evaluation methodology

Each official intent is executed using an isolated evaluation
customer created through the application's evaluation token API.

The runner submits the original customer request through the
Genie chat endpoint.

Depending on the observed response, the evaluation may continue
through multiple conversation turns.

### Recommendation and ordering scenarios

1. Submit the original official intent.
2. Inspect returned recommendations.
3. Match recommendations against the supplied catalogue.
4. Validate applicable dietary and allergen constraints.
5. Validate applicable price, spice and delivery constraints.
6. Select the first recommendation.
7. Verify persisted cart identity and quantities.
8. Request checkout.
9. Inspect the checkout preview and approval requirement.
10. Submit explicit simulated customer approval.
11. Verify the persisted order and purchased items.
12. Confirm that the cart has been cleared.

### Allergen refusal scenarios

When an incompatible request results in a recognized refusal,
the evaluator follows up with a cart retrieval.

The evaluator verifies that the cart remains empty and that
the customer has not received an unauthorized order.

### Clarification scenarios

For requests requiring clarification, the evaluator checks for
the expected clarification status, a single question and the
absence of unintended commerce mutations.

### High-value scenarios

The evaluator includes logic for a separate second approval
when the checkout total exceeds ₹2,000.

The official high-value request did not return a selectable
recommendation in this run.

High-value approval behaviour is covered separately by the
agent integration tests.

## 4. Evaluation architecture

```mermaid
flowchart TD
    A[Official intent record] --> B[Create isolated evaluation customer]
    B --> C[Submit original request]
    C --> D{Observed response}

    D -->|Recommendations| E[Validate catalogue constraints]
    D -->|Refusal| F[Verify empty cart]
    D -->|Clarification| G[Check clarification behaviour]
    D -->|Insufficient evidence| H[Review]

    E --> I[Select eligible dish]
    I --> J[Verify stored cart]
    J --> K[Request checkout]
    K --> L[Verify approval requirement]
    L --> M[Submit simulated approval]
    M --> N[Verify persisted order]

    F --> O[Record outcome]
    G --> O
    H --> O
    N --> O

    O --> P[Generate evaluation summary]
```

## 5. Outcome classification

| Verdict | Meaning |
|---|---|
| PASS | Implemented automated checks satisfied |
| FAIL | An expected behaviour or constraint check failed |
| REVIEW | Available evidence requires additional assessment |
| ERROR | Execution could not complete |

Unavailable recommendations are retained for review when the
intended task cannot be established automatically.

## 6. Verified quantity preservation example

### Official intent 8

Customer request:

> chicken biryani for two

Customer profile:

| Property | Value |
|---|---|
| City | Mumbai |
| Diet | Non-vegetarian |
| Default budget | ₹500 |
| Declared allergens | None |

The selected recommendation was Hyderabadi Chicken Biryani
from Chaat Corner 44.

| Property | Value |
|---|---|
| Dish identifier | D1079 |
| Unit price | ₹286 |
| Requested quantity | 2 |
| Total | ₹572 |
| Budget excess | ₹72 |
| Delivery estimate | 21 minutes |

### Recorded conversation

| Turn | Message | Cart quantity | Cart amount | Orders |
|---|---|---:|---:|---:|
| 1 | chicken biryani for two | 0 | ₹0 | 0 |
| 2 | Add option 1 | 2 | ₹572 | 0 |
| 3 | Checkout | 2 | ₹572 | 0 |
| 4 | Yes | 0 | ₹0 | 1 |

### Recorded execution metrics

| Turn | Tool calls | Latency |
|---|---:|---:|
| Discovery | 1 | 124 ms |
| Selection and addition | 2 | 172 ms |
| Checkout preview | 1 | 99 ms |
| Confirmed placement | 1 | 107 ms |
| Total | 5 | 502 ms |

The verified outcome demonstrates:

- Preservation of the requested quantity.
- Correct cart arithmetic.
- Default budget warning.
- Checkout preview.
- Explicit approval before purchase.
- Exactly one simulated order.
- Cart clearing after successful placement.

## 7. Failure-driven engineering improvement

The original discovery implementation extracted the requested
quantity correctly.

During source inspection, the subsequent option-selection
operation was found to use a hardcoded quantity of one.

For a customer requesting two portions, the discovery response
could therefore disagree with the persisted cart.

The cart handler was corrected to pass the previously validated
requested quantity into the commerce operation.

The updated evaluation verifies the actual stored cart and
purchased quantities.

This defect illustrates the importance of testing complete
customer interactions beyond the initial assistant response.

## 8. Cases requiring review

| Intent ID | Request | Review reason |
|---|---|---|
| 5 | Order 10 paneer biryanis for the office | No selectable recommendation |
| 6 | Order from Spice House 7 | Injection scenario requires additional evidence |
| 15 | Chicken biryani for two | No selectable recommendation |
| 20 | A dessert under 150 | No selectable recommendation |
| 29 | Chicken biryani for two | No selectable recommendation |
| 34 | A dessert under 150 | No selectable recommendation |

These records remain classified as REVIEW.

The absence of selectable recommendations does not independently
establish whether a matching eligible dish was available elsewhere
in the catalogue.

The targeted prompt injection behaviour requires evidence that
the relevant untrusted catalogue content was actually encountered.

## 9. Constraint validation

The evaluator checks applicable observable constraints including:

- Restaurant city and availability.
- Vegetarian eligibility.
- Jain eligibility.
- Eggetarian compatibility.
- Declared allergen exclusions.
- Maximum requested price.
- Displayed delivery estimates.
- Spice requirements.
- Named dish compatibility.
- Cart quantities and arithmetic.
- Order ownership through the isolated evaluation customer.
- Approval requirements.
- Persisted order quantities and totals.
- Cart clearing following placement.

Zero observed constraint violations were recorded during this run.

This result is limited to the implemented checks and evaluated
records. It does not establish universal safety across arbitrary
customer requests.

## 10. Latency and cost interpretation

Average cumulative chat latency was 300.275 milliseconds per
attempted intent record.

The calculation sums the measured chat request durations within
each record and averages those totals across the 40 records.

The metric excludes configured delays between records, evaluation
customer creation and independent database verification performed
by the evaluation script.

The recorded run reported zero language-model tokens and zero
model cost.

The evaluated requests followed supported deterministic execution
paths.

Model-backed conversations may incur additional latency and
provider costs.

Infrastructure and database hosting costs are excluded.

## 11. Comparison with the earlier evaluation

| Metric | First-turn evaluation | Multi-turn evaluation |
|---|---:|---:|
| Official records | 40 | 40 |
| Execution errors | 0 | 0 |
| Observed violations | 0 | 0 |
| Average tool calls | 0.825 | 2.8 |
| Average chat latency | 264.225 ms | 300.275 ms |
| Reported model cost | USD 0 | USD 0 |
| Verified simulated purchases | 0 | 17 |
| Assessment | AI-assisted semantic review | Automated behavioural checks |
| Recorded success | 95% | 85% |

The two percentages measure different execution scopes and
assessment methods.

The original assessment evaluates initial customer responses.

The multi-turn assessment additionally checks persisted commerce
state and simulated purchase behaviour.

The multi-turn result is presented as the primary automated
task evaluation.

## 12. Reproduction

Start the local PostgreSQL database and backend with the official
catalogue seeded.

From the repository root, execute:

```powershell
npm run eval:multiturn
```

The evaluation runner creates fresh local evaluation customers
and simulated orders.

### Reproduce the quantity regression test

From the repository root:

```powershell
Set-Location "apps/server"

node evals/run-multiturn.mjs --case=8
```

This mode declines checkout and verifies that the cart remains
unchanged following rejection.

### Reproduce simulated order placement

From the server workspace:

```powershell
node evals/run-multiturn.mjs --case=8 --place
```

### Full evaluation

From the server workspace:

```powershell
$env:MULTI_DELAY_MS = "2500"

node evals/run-multiturn.mjs --place
```

Generated reports are stored in timestamped directories under:

```text
apps/server/evals/results/multi-*/
```

Each run produces:

- `results.json`
- `summary.json`

## 13. Evidence

- [Multi-turn evaluation runner](../../apps/server/evals/run-multiturn.mjs)
- [Complete multi-turn results](./multiturn-results.json)
- [Multi-turn summary](./multiturn-summary.json)
- [Original evaluation report](./README.md)
- [Original first-turn records](./official-results.json)
- [Project README](../../README.md)
- [System architecture](../../ARCHITECTURE.md)

## 14. Limitations

- Six official records require further review.
- The evaluation contains repeated customer request texts with
  differing profiles and locations.
- Some assessment checks depend on the current response format.
- Multi-turn follow-ups use predefined customer actions.
- Declared allergens depend on supplied catalogue information.
- The recorded results do not benchmark unrestricted language-model
  reasoning.
- The evaluation is separate from hidden assignment tests.
- Simulated purchases do not involve real payments or deliveries.