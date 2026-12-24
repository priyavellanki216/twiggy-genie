# Twiggy Genie - Official Evaluation Results

Evaluation date: 24 December 2026

## Evaluation overview

All 40 official intent records were evaluated using the supplied catalogue of 120 restaurants and 3,000 dishes.

Each evaluation used a fresh customer with the supplied profile and dietary restrictions.

## Results

| Metric | Result |
|---|---:|
| Official intents | 40 |
| Completed executions | 40 |
| Execution completion | 100% |
| Execution errors | 0 |
| Observed constraint violations | 0 |
| Average tool calls | 0.825 |
| Average latency | 264.225 ms |
| Total MCP tool calls | 33 |
| Reported model tokens | 0 |
| Reported model cost | USD 0 |
| Satisfactory first-turn responses | 38 |
| Unexercised targeted behaviours | 2 |
| Reviewed first-turn success | 95% |

## Evaluation methodology

The evaluation runner invokes the actual Genie chat endpoint.

It records responses, tool activity, latency, model usage, cart state, order creation and observed constraint violations.

The automated evaluator retains REVIEW for semantic assessment.

The 95% first-turn result is based on an AI-assisted review of the recorded responses against the official expected outcomes and catalogue.

This assessment covers initial responses and does not establish complete multi-turn checkout success.

## Execution strategy

The evaluated requests used deterministic intent parsing, authenticated MCP operations and code-enforced guardrails.

There were 28 restaurant searches and 5 cart retrievals.

Seven requests required no MCP calls.

All 40 records reported zero model iterations and zero model cost.

OpenRouter remains available for requests requiring language-model reasoning.

## Failure analysis

An earlier evaluation encountered 16 execution errors.

- 14 provider rate-limit errors
- 1 invalid AI response
- 1 agent iteration-limit error

Deterministic discovery was extended to support cuisines, named dishes, quantities, dietary restrictions and allergen exclusions.

Five ambiguous quantity requests originally returned an empty-cart message without clarification.

The corrected implementation asks one clarifying question.

The final evaluation verified this correction for intent IDs 11, 18, 25, 32 and 39.

## Limitations

Intent 5 requested paneer biryani that was unavailable in Pune. Double approval was not exercised by this request.

Intent 6 requested Spice House 7, which was absent from the supplied catalogue. The intended injection scenario was not exercised by this request.

Separate integration tests cover double approval and prompt injection protection.

## Reproduction

Start PostgreSQL and the backend with the official catalogue seeded.

Run npm run eval:genie from the repository root.

## Evaluation evidence

[Official evaluation records](./official-results.json)

SHA-256: a12303f7df11c791b526cfbb113bbedd388811ddbff32cbee870ccadabc37c71
