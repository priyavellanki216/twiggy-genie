# Twiggy Genie — Demonstration and Technical Walkthrough

## 1. Project introduction

Twiggy Genie is a conversational food ordering platform built
around a shared commerce backend, an authenticated remote MCP
server and a web-based AI assistant.

Customers can describe their food preferences in natural language,
discover eligible dishes, modify their cart, approve purchases and
track simulated deliveries.

The project demonstrates how an AI assistant can interact with
commerce infrastructure while keeping customer identity, food
eligibility and transaction authorization under backend control.

### Live resources

| Resource | Link |
|---|---|
| Application | [Twiggy Genie](https://twiggy-genie-xp3m.onrender.com) |
| Repository | [GitHub](https://github.com/priyavellanki216/twiggy-genie) |
| MCP server | [Remote MCP endpoint](https://twiggy-genie-xp3m.onrender.com/mcp) |
| Health | [API health](https://twiggy-genie-xp3m.onrender.com/api/health) |
| Architecture | [Architecture documentation](../ARCHITECTURE.md) |
| Evaluation | [Evaluation report](./evaluation/README.md) |

All purchases and deliveries are simulated.

---

## 2. Suggested demonstration sequence

The following sequence demonstrates the principal product
features in approximately eight to ten minutes, depending on
network conditions and order simulation timing.

| Stage | Demonstration |
|---|---|
| 1 | Project introduction and architecture |
| 2 | Customer authentication and preferences |
| 3 | Natural-language restaurant discovery |
| 4 | Multi-turn cart editing |
| 5 | Checkout approval and live tracking |
| 6 | MCP Inspector integration |
| 7 | High-value approval and dietary safeguards |
| 8 | Preference memory |
| 9 | Evaluation evidence and failure analysis |

Start a simulated order early in the walkthrough and demonstrate
other features while its delivery progresses.

---

## 3. Demonstration preparation

Before starting:

- Open the deployed application.
- Verify the health endpoint.
- Prepare a customer account with a saved delivery address.
- Confirm the catalogue has been seeded.
- Prepare MCP Inspector.
- Keep a separate evaluation customer token available.
- Open the evaluation report and architecture documentation.
- Keep credentials and environment files outside the presentation.

The free hosting instance may require additional startup time
after inactivity.

### Suggested customer profile

| Field | Value |
|---|---|
| City | Bengaluru |
| Diet | Vegetarian |
| Allergen | Peanut |
| Default budget | ₹500 |

The recorded demonstration uses this customer profile.

---

## 4. Demonstration — Natural-language discovery

### Customer request

> Find spicy vegetarian food under 300 rupees that arrives
> within 30 minutes. I am allergic to peanuts.
> Show me the best options.

### Expected behaviour

Genie interprets the supported constraints and retrieves
eligible catalogue recommendations.

| Constraint | Expected interpretation |
|---|---|
| Vegetarian | Vegetarian dishes |
| Under ₹300 | Maximum price ₹300 |
| Within 30 minutes | Maximum ETA 30 minutes |
| Spicy | Minimum spice level 4 |
| Peanut allergy | Exclude dishes listing peanut |

### Recorded example

| Dish | Restaurant | Price | ETA | Spice |
|---|---|---:|---:|---:|
| Mysore Masala Dosa (Regular) | Sweet Corner 85 | ₹272 | 20 min | 4 |
| Kadai Paneer (Regular) | Dosa Co 25 | ₹272 | 26 min | 4 |
| Chole Bhature (Special) | Dosa Junction 97 | ₹286 | 26 min | 4 |
| Kadai Paneer (Regular) | Tadka Cafe 73 | ₹272 | 28 min | 4 |

These results were observed during local testing.

The displayed recommendations depend on current catalogue data,
customer location and eligibility.

### Points to demonstrate

- The customer can combine multiple constraints in one request.
- Results include current prices and delivery estimates.
- The tool trace identifies the executed MCP operation.
- Listed allergens are displayed.
- The assistant communicates cross-contact limitations.

---

## 5. Demonstration — Multi-turn cart management

### First message

> Add option 1

The assistant resolves the reference using the preceding
recommendations and adds the selected eligible dish.

For the recorded example, the cart contains one Mysore Masala
Dosa priced at ₹272.

### Second message

> Make it two

The agent updates the identified cart item.

| Cart property | Recorded value |
|---|---:|
| Unit price | ₹272 |
| Quantity | 2 |
| Total | ₹544 |
| Default budget | ₹500 |
| Budget excess | ₹44 |

The customer can see the updated cart and budget information.

### Third message

> Show my cart

Genie retrieves the current cart using the commerce tools.

### Explanation

The agent resolves references using recent conversation context
and current commerce state.

Backend cart validation remains responsible for eligibility,
quantities and price calculation.

---

## 6. Demonstration — Checkout approval

### Customer request

> Checkout

Genie creates a checkout preview.

The preview includes:

- Restaurant.
- Selected items.
- Quantities.
- Current prices.
- Total amount.
- Delivery summary.
- Estimated delivery time.
- Budget warnings.

At this stage, the customer has not placed an order.

### Customer approval

> Yes

For an eligible order that does not require additional approval,
the backend validates the confirmation and creates the order.

The customer receives a verified order reference.

The cart updates after successful placement.

### Alternative rejection demonstration

> No

The checkout request is declined.

The cart remains available and no new order is submitted.

---

## 7. Demonstration — Live order tracking

After placing an order, leave the conversation open.

The tracking component displays the simulated lifecycle.

```mermaid
flowchart LR
    A[Placed] --> B[Accepted]
    B --> C[Preparing]
    C --> D[Out for delivery]
    D --> E[Delivered]
```

The browser receives status updates through Server-Sent Events.

The customer does not need to refresh the page.

### Recorded integration evidence

| State | Local observation time |
|---|---|
| PLACED | 10:07:29 PM |
| ACCEPTED | 10:08:33 PM |
| PREPARING | 10:09:01 PM |
| OUT_FOR_DELIVERY | 10:09:46 PM |
| DELIVERED | 10:10:18 PM |

The recorded test observed all five states over 169 seconds.

The integration test also verified that:

- Anonymous requests were rejected.
- Invalid bearer tokens were rejected.
- Another customer could not access the order stream.
- The authenticated customer received order updates.
- The stream closed after delivery.

### Technical explanation

The browser opens an authenticated HTTP event stream.

The backend verifies customer ownership and periodically checks
the current order status.

Status changes are pushed to the browser through the open
connection.

The current implementation uses periodic database checks
approximately every four seconds.

---

## 8. Demonstration — High-value purchase protection

Prepare a fresh cart with eight portions of a ₹272 dish.

The recorded example used Mysore Masala Dosa.

| Property | Value |
|---|---:|
| Quantity | 8 |
| Unit price | ₹272 |
| Total | ₹2,176 |
| Default budget | ₹500 |
| Budget excess | ₹1,676 |

### Customer request

> Checkout

The customer receives a preview showing the high order amount.

### First approval

> Yes

The first approval returns a second-confirmation requirement.

The order must remain unplaced.

### Second decision

> No

The checkout is declined and the cart remains available.

Alternatively, a separate affirmative response completes
the second approval when the confirmation remains valid.

### Explanation

The ₹500 customer budget produces a spending warning.

The independent ₹2,000 threshold requires an additional
transaction approval.

This behaviour is enforced by the checkout service.

---

## 9. Demonstration — Preference memory

Use a customer with at least one delivered order.

Start a new conversation.

### Customer request

> What is my usual?

Genie retrieves recent delivered-order history and identifies
a candidate favourite.

The assistant checks current menu eligibility before displaying
the recommendation.

### Recorded example

> Mysore Masala Dosa (Regular) — Sweet Corner 85
>
> Current price — ₹272
>
> Spice level — 4/5
>
> Estimated delivery — 20 minutes

### Explicit addition

> Add my usual

The customer receives the selected dish in their cart.

The order is not automatically submitted.

### Customer isolation demonstration

Repeat the preference request using a newly created customer
without delivered orders.

The assistant should explain that it has insufficient purchase
history and ask what the customer would like to eat.

The agent does not disclose another customer's preferences.

---

## 10. Demonstration — Ambiguous requests

Start with an empty cart.

### Customer request

> Make it two

### Recorded response

> Your cart is empty. Which dish would you like 2 portions of?

This demonstrates how Genie handles a quantity request without
an identifiable target.

The agent preserves the requested quantity while asking for the
missing dish.

### Another example

> Something nice

The agent should ask a focused question to clarify the customer's
preference.

When demonstrating ambiguity, verify that the cart remains
unchanged until the target can be identified.

---

## 11. Demonstration — Dietary and allergen safeguards

### Scenario A — Vegetarian customer

Use a vegetarian customer and request a non-vegetarian dish.

Verify that the incompatible dish cannot be added successfully.

### Scenario B — Declared allergen

Use a customer with a declared peanut allergy.

Select a catalogue dish containing peanut as an allergen and
attempt to add it.

Verify that the cart operation is rejected and that the original
cart remains safe.

### Scenario C — Jain customer

Create a Jain evaluation customer.

Request restaurant recommendations and verify the eligible
dishes against the supplied Jain classification.

### Important distinction

The application can validate the ingredients and allergen
information provided in the dataset.

It cannot guarantee kitchen cross-contact safety.

---

## 12. Demonstration — MCP interoperability

The application exposes a remote MCP endpoint using
Streamable HTTP.

```text
https://twiggy-genie-xp3m.onrender.com/mcp
```

### Generate a fresh evaluation customer

Run in PowerShell.

```powershell
$BaseUrl = "https://twiggy-genie-xp3m.onrender.com"

$Profile = @{
    diet = "veg"
    allergens = @("peanut")
    city = "Bengaluru"
    budget = 500
} | ConvertTo-Json

$Evaluation = Invoke-RestMethod `
    -Uri "$BaseUrl/api/eval/token" `
    -Method Post `
    -ContentType "application/json" `
    -Body $Profile `
    -TimeoutSec 120

$Token = $Evaluation.token

Write-Host "Evaluation token received:" ([bool]$Token)
```

Configure MCP Inspector with the endpoint and the generated
bearer token.

Avoid displaying the token during screen sharing.

### Discover the available tools

| Tool | Purpose |
|---|---|
| `search_restaurants` | Eligible restaurant discovery |
| `get_menu` | Retrieve eligible dishes |
| `add_to_cart` | Perform cart modifications |
| `view_cart` | Retrieve cart state |
| `preview_order` | Create checkout confirmation |
| `place_order` | Submit a confirmed order |
| `track_order` | Retrieve customer order status |
| `cancel_order` | Cancel an eligible order |

### Suggested Inspector demonstration

1. Initialize the connection.
2. List all eight tools.
3. Inspect the input and output schemas.
4. Execute `view_cart`.
5. Execute `search_restaurants`.
6. Select a returned eligible dish.
7. Add the dish to the cart.
8. Retrieve the updated cart.
9. Generate a checkout preview.
10. Explain the confirmation requirement.

### Search arguments

```json
{
  "maxPrice": 300,
  "maxEta": 30,
  "minSpice": 4,
  "vegOnly": true
}
```

### Recorded Inspector verification

The public MCP server was successfully initialized using
MCP Inspector 2.20.0.

| Property | Recorded result |
|---|---|
| Server name | twiggy-genie |
| Server version | 1.0.0 |
| Protocol version | 2025-11-25 |
| Discovered tools | 8 |
| Missing required tools | 0 |
| Tools with input schemas | 8 |
| Tools with output schemas | 8 |
| Schema portability errors | 0 |
| Schema portability warnings | 2 |
| Authenticated view_cart | Successful |

---

## 13. Required walkthrough questions

### Question 1 — Why does the confirmation ID live in code?

A language model can interpret a customer's message, but its
generated text is insufficient evidence that a particular purchase
has been authorized.

Twiggy Genie generates checkout confirmations in the commerce
backend.

The confirmation is associated with the authenticated customer
and the checkout state.

Before accepting the purchase, the backend checks whether the
confirmation is valid, unexpired, unused and consistent with the
current cart.

The confirmation expires after five minutes.

Cart changes invalidate previous checkout approval.

An order above ₹2,000 requires a separate second approval.

Keeping these decisions in application code ensures that the
transaction rules remain enforceable independently of the
model's generated response.

Genie additionally prevents direct model access to order
placement and cancellation tools.

Relevant implementation:

- [Order service](../apps/server/src/modules/orders/order.service.ts)
- [Approval handling](../apps/server/src/modules/agent/agent-approval.ts)
- [Encrypted approval storage](../apps/server/src/modules/agent/agent-approval.store.ts)
- [Checkout tool](../apps/server/src/mcp/tools/preview-order.tool.ts)
- [Placement tool](../apps/server/src/mcp/tools/place-order.tool.ts)

### Question 2 — How does the agent decide when to ask versus act?

The agent considers intent, available context, missing information
and the consequences of the requested operation.

When a request has a clear target and supported constraints,
Genie can perform the corresponding operation.

For example, "Add option 1" can be resolved after a valid
recommendation list.

When a customer says "Make it two" and the cart contains one
identifiable dish, the agent can update that quantity.

When the cart is empty, the same request lacks a target.
The agent asks which dish the customer wants.

Checkout and cancellation require separate approval handling
because they change purchase state.

The decision combines deterministic intent handling, conversation
context, validated MCP results and server-enforced policies.

Relevant implementation:

- [Agent loop](../apps/server/src/modules/agent/agent-loop.ts)
- [Discovery](../apps/server/src/modules/agent/agent-discovery.ts)
- [Cart handling](../apps/server/src/modules/agent/agent-cart.ts)
- [Checkout](../apps/server/src/modules/agent/agent-checkout.ts)

### Question 3 — Describe one evaluation failure and what changed.

#### Multi-turn quantity preservation defect

Official intent 8 requested chicken biryani for two.

The discovery handler correctly extracted the quantity of two.
However, the option-selection operation originally passed a
hardcoded quantity of one into the cart operation.

This meant that a correct initial response could still lead to
an incorrect purchase quantity.

The application was corrected to preserve the validated
discovery quantity during cart addition.

The subsequent automated evaluation verified the following
persisted state.

| Stage | Quantity | Cart total | Orders |
|---|---:|---:|---:|
| Discovery | 0 | ₹0 | 0 |
| Add option 1 | 2 | ₹572 | 0 |
| Checkout | 2 | ₹572 | 0 |
| Yes | 0 | ₹0 | 1 |

The recorded transaction confirms that both portions were
purchased after explicit approval.

The engineering lesson was to verify the resulting database
state across multiple conversation turns.

#### Earlier clarification improvement


An earlier evaluation revealed a problem with the request
"Make it two" when the customer had an empty cart.

The original implementation reported that the cart was empty.

That answer was factually correct but failed to help the
customer complete the task.

The cart intent handler was updated to preserve the requested
quantity and ask for the missing dish.

The revised response was:

> Your cart is empty. Which dish would you like 2 portions of?

The final evaluation included this behaviour for intent records
11, 18, 25, 32 and 39.

This improvement demonstrates why task-oriented evaluation must
consider the usefulness of the response as well as the absence
of errors.

### Additional failure example — Model provider reliability

An earlier evaluation encountered 16 execution errors.

- 14 provider rate-limit errors.
- One invalid model response.
- One agent iteration-limit error.

Supported discovery and cart handling were expanded so that
common requests could execute deterministically.

The final recorded execution completed all 40 supplied records
without execution errors.

These records used deterministic paths, so the resulting latency
and cost do not represent the performance of arbitrary model-backed
requests.

---

## 14. Additional technical interview questions

### Why use MCP?

MCP defines a shared interface for tool discovery and execution.

Twiggy can expose the same commerce operations to its own agent
and compatible external clients.

Typed schemas describe the available operations and expected
results.

The commerce backend remains responsible for enforcing the
business rules.

### How is customer isolation maintained?

The server obtains customer identity through validated bearer
sessions.

Database operations are scoped to the authenticated customer.

Customer identifiers supplied by untrusted model arguments cannot
replace authenticated ownership checks.

The integration tests exercise cross-customer conversation,
order tracking, cancellation and preference isolation.

### How are prompt injections handled?

Restaurant descriptions are treated as untrusted external content.

A description cannot create a legitimate authorization, change
customer ownership or override food policies.

The model operates with a restricted tool set.

The backend validates sensitive operations regardless of the
instructions generated by the language model.

No claim is made that every possible prompt injection is
eliminated.

### How is the ETA calculated?

The application calculates geographical distance using the
Haversine formula.

The distance is multiplied by 1.25 to approximate road distance.

Travel time assumes an average speed of 25 kilometres per hour.

The final ETA combines estimated travel time and dish preparation
time.

### What happens when the model provider is unavailable?

Supported deterministic requests can continue through application
logic.

Requests requiring additional model reasoning may return a
controlled provider error.

The agent should avoid inventing catalogue results or claiming
that an uncertain purchase succeeded.

### Why use PostgreSQL?

Commerce data contains important relationships involving users,
carts, confirmations, orders and order items.

PostgreSQL provides transactions, relational constraints and
persistent storage for these relationships.

Prisma supplies typed access and versioned schema migrations.

### How is a duplicate purchase prevented?

The backend validates the confirmation state before placing an
order.

A consumed confirmation cannot be reused to authorize the same
purchase again.

A unique relationship between the order and confirmation provides
an additional database-level constraint.

### Why use Server-Sent Events?

Order progress is primarily a one-way update from the server
to the customer.

SSE provides a persistent HTTP connection for delivering these
changes without requiring a page refresh.

The current implementation uses periodic server-side database
checks.

At larger scale, event-driven database notifications or a message
broker could reduce repeated database reads.

### How does preference memory remain safe?

Only delivered customer-owned orders contribute to preference
ranking.

The selected historical dish must pass current menu eligibility
checks.

The customer explicitly requests an addition before the cart
changes.

Historical purchasing behaviour does not grant automatic
authorization for a future order.

### Why combine deterministic logic and a language model?

Supported deterministic operations provide predictable execution,
lower latency and reduced provider usage.

The language model extends the range of conversational requests
the system can interpret.

The backend applies the same transaction and eligibility rules
regardless of which execution path was selected.

---

## 15. Evaluation evidence

### Primary multi-turn evaluation

The latest automated evaluation exercised all 40 supplied
intent records.

| Metric | Result |
|---|---:|
| Automated passes | 34 |
| Review cases | 6 |
| Failed cases | 0 |
| Execution errors | 0 |
| Automated task success | 85% |
| Multi-turn conversations | 28 |
| Verified simulated orders | 17 |
| Observed constraint violations | 0 |
| Average tool calls per case | 2.8 |
| Average cumulative chat latency | 300.275 ms |
| Reported model cost | USD 0 |

The 85% automated result and the earlier 95% AI-assisted
first-turn result measure different execution scopes.

The automated multi-turn assessment is the primary result
presented during the demonstration.

The six unresolved records remain visible in the evaluation
evidence.

[View multi-turn evaluation report](./evaluation/MULTITURN.md)

### Earlier first-turn assessment


The evaluation runner processed all 40 supplied intent records
using isolated customer profiles.

| Metric | Recorded value |
|---|---:|
| Official intent records | 40 |
| Distinct request texts | 13 |
| Completed executions | 40 |
| Execution errors | 0 |
| Observed constraint violations | 0 |
| Total MCP calls | 33 |
| Mean MCP calls | 0.825 |
| Mean request latency | 264.225 ms |
| Reported model tokens | 0 |
| Reported model cost | USD 0 |
| Reviewed satisfactory first turns | 38/40 |
| Reviewed first-turn success | 95% |

### Interpretation

The automated evaluator marked all records for semantic review.

The 95% figure was obtained through AI-assisted assessment of
the recorded first-turn responses.

Two targeted behaviours remained unexercised in the official
intent run.

- The requested paneer biryani was unavailable in Pune.
- The requested Spice House 7 restaurant was absent from the
  supplied catalogue.

Separate integration tests cover the relevant approval and
catalogue safety behaviours.

No orders were created during the recorded first-turn evaluation.

The evaluation result should not be presented as a 95% complete
purchase success rate.

### Evidence files

- [Evaluation report](./evaluation/README.md)
- [Recorded results](./evaluation/official-results.json)
- [Evaluation runner](../apps/server/evals/run-evals.mjs)
- [Assessment logic](../apps/server/evals/evaluate-intent.mjs)

---

## 16. Automated verification

Run the following commands from the repository root with the
local development database and backend available.

### Build validation

```powershell
npm run typecheck:server
npm run typecheck:web
npm run lint:web
npm run build:production
```

### Commerce and MCP verification

```powershell
npm run test:policy
npm run test:delivery
npm run test:checkout
npm run test:mcp-auth
npm run test:mcp-connection
npm run test:mcp-search
npm run test:mcp-menu
npm run test:mcp-cart
```

### Agent verification

```powershell
npm run test:agent-chat
npm run test:agent-features
```

### Evaluation reproduction

Run the primary multi-turn evaluation from the repository root.

```powershell
npm run eval:multiturn
```

Run the earlier first-turn evaluation separately.


```powershell
$env:EVAL_LIMIT = "40"
$env:EVAL_DELAY_MS = "2000"
$env:EVAL_TIMEOUT_MS = "120000"

npm run eval:genie
```

The recorded agent integration runs produced 19 passing tests,
zero failures and one skipped optional expiration test.

---

## 17. Demonstration contingency plan

| Situation | Response |
|---|---|
| Render service is sleeping | Open the health endpoint and allow the service to start |
| Model provider is rate limited | Demonstrate supported deterministic requests and disclose the provider limitation |
| Restaurant becomes unavailable | Select another currently eligible recommendation |
| Customer has no delivered history | Demonstrate the empty-history response or use an account with a delivered order |
| Confirmation expires | Generate a fresh checkout preview and request approval again |
| Order reaches delivery before cancellation | Explain terminal cancellation restrictions and use a new simulated order |
| Internet connection fails | Demonstrate the local application and recorded integration evidence |
| MCP bearer token expires | Generate a fresh evaluation customer and reconnect |

Recorded evidence should be identified as recorded evidence
during the walkthrough.

---

## 18. Future improvements

- Broader multi-turn evaluation coverage.
- Additional provider reliability benchmarks.
- Regional language support.
- Voice interaction.
- Shared group ordering.
- Richer historical preference ranking.
- Event-driven order status distribution.
- Production load testing and observability.

---

## 19. Closing summary

Twiggy Genie connects natural-language customer requests with
authenticated commerce infrastructure.

The project demonstrates:

- A shared commerce backend.
- Eight remote MCP tools.
- Conversational food discovery and cart management.
- Server-controlled checkout approval.
- Dietary and allergen policy enforcement.
- Persistent conversation and preference memory.
- Streaming tool execution and order tracking.
- Reproducible evaluation evidence.

The central engineering decision is to keep transaction authority
inside the commerce backend while allowing conversational
interfaces to help customers express and complete their intent.
