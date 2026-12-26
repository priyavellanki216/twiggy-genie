# Twiggy Genie — System Architecture

## 1. Overview

Twiggy Genie is a conversational food ordering platform built
around three cooperating systems.

1. A commerce API responsible for restaurants, menus, customers,
   carts and orders.
2. A remote Model Context Protocol server exposing authenticated
   commerce operations.
3. A conversational web assistant that interprets customer
   requests and executes commerce tools.

The architecture separates language understanding from transaction
authorization.

The language model can assist with understanding customer intent.
The backend owns customer identity, food eligibility, product
prices, cart state, approval validation and order creation.

This separation allows different MCP-compatible clients to use
the same commerce rules.

---

## 2. Design objectives

| Objective | Architectural decision |
|---|---|
| Customer isolation | Resolve identity from authenticated database-backed sessions |
| Food safety | Enforce dietary and allergen policies in application code |
| Transaction safety | Require server-generated checkout confirmations |
| Agent interoperability | Expose commerce operations through standard MCP tools |
| Reliability | Handle supported requests deterministically |
| Transparency | Display tool activity, cart state and order progress |
| Reproducibility | Use database migrations, validated seeding and integration tests |
| Deployment simplicity | Serve the React application and Express API together |

---

## 3. High-level architecture

```mermaid
flowchart TD
    User[Customer]
    External[External MCP Client]

    subgraph Frontend
        UI[React Dashboard]
        Chat[Chat Panel]
        Cart[Live Cart]
        Tracking[Live Order Tracker]
    end

    subgraph Backend
        Express[Express Application]
        Auth[Authentication Middleware]
        Agent[Genie Agent]
        MCP[MCP Server]
        Commerce[Commerce Services]
        Policies[Eligibility and Checkout Policies]
        Simulator[Order Simulator]
        SSE[Order Events Endpoint]
    end

    Provider[OpenRouter]
    DB[(PostgreSQL)]

    User --> UI
    UI --> Chat
    UI --> Cart
    UI --> Tracking

    Chat --> Express
    Cart --> Express
    Tracking --> SSE

    Express --> Auth
    Auth --> Agent
    Auth --> Commerce

    Agent --> Provider
    Provider --> Agent
    Agent --> MCP
    External --> MCP

    MCP --> Commerce
    Commerce --> Policies
    Commerce --> DB
    Agent --> DB
    Auth --> DB

    Simulator --> DB
    SSE --> DB
```

The backend provides the shared transaction boundary.

The web assistant and external MCP clients use the same underlying
commerce services.

---

## 4. Technology choices

### 4.1 React and TypeScript

The frontend uses React with TypeScript and Vite.

React components represent the major customer-facing application
areas.

- Authentication and address setup.
- Conversation navigation.
- Streaming chat.
- Tool activity.
- Checkout approval.
- Cart management.
- Order history.
- Live delivery tracking.

TypeScript provides compile-time validation for frontend state,
component properties and API response handling.

### 4.2 Node.js and Express

Express hosts the REST API, MCP transport, chat streaming endpoints
and production frontend.

Using one backend application reduces deployment complexity and
allows different interfaces to share authentication, commerce
services and database infrastructure.

### 4.3 PostgreSQL and Prisma

PostgreSQL stores relational commerce data and conversation state.

Prisma provides typed database access, schema management,
transactions and migrations.

Relational storage supports the ownership relationships between
customers, addresses, carts, orders, confirmations and conversations.

### 4.4 Model Context Protocol

The official MCP TypeScript SDK provides remote commerce tool
discovery and execution.

The server uses Streamable HTTP and bearer authentication.

Clients can inspect tool schemas before execution and receive
structured tool results.

### 4.5 OpenRouter

OpenRouter provides access to tool-calling language models.

The provider is configured through environment variables so that
model selection can change independently of commerce logic.

Supported deterministic requests can be handled without consuming
model tokens.

---

## 5. Repository architecture

```text
apps/server/src/
├── lib/
├── middleware/
├── mcp/
│   ├── schemas/
│   ├── tools/
│   ├── mcp.routes.ts
│   └── mcp.server.ts
├── modules/
│   ├── agent/
│   ├── auth/
│   ├── cart/
│   ├── eval/
│   ├── orders/
│   ├── policies/
│   ├── profile/
│   └── restaurants/
├── scripts/
├── app.ts
└── server.ts
```

### Backend responsibilities

| Directory | Responsibility |
|---|---|
| `lib` | Database access, security helpers, cities and delivery calculations |
| `middleware` | Web and MCP authentication |
| `mcp` | Remote transport, tool registration and structured schemas |
| `modules/agent` | Conversation orchestration, tool execution and approvals |
| `modules/auth` | Authentication and token management |
| `modules/cart` | Customer cart operations |
| `modules/eval` | Evaluation customer creation |
| `modules/orders` | Checkout, placement, tracking and simulation |
| `modules/policies` | Food eligibility rules |
| `modules/profile` | Customer preferences and addresses |
| `modules/restaurants` | Catalogue discovery and menu access |
| `scripts` | Dataset validation and database seeding |

### Frontend responsibilities

```text
apps/web/src/
├── api/
├── components/
│   ├── auth/
│   ├── cart/
│   ├── chat/
│   ├── layout/
│   └── orders/
├── pages/
├── styles/
└── types/
```

The frontend separates API communication, presentation,
application state and shared TypeScript types.

---

## 6. Database architecture

The database schema is defined in
[Prisma schema](./apps/server/prisma/schema.prisma).

### 6.1 Principal relationships

```mermaid
erDiagram
    USER ||--o| PROFILE : has
    USER ||--o{ ADDRESS : owns
    USER ||--o{ ACCESS_TOKEN : receives
    USER ||--o| CART : owns
    USER ||--o{ ORDER : places
    USER ||--o{ CONVERSATION : creates

    RESTAURANT ||--o{ DISH : offers
    RESTAURANT ||--o{ ORDER : receives

    CART ||--o{ CART_ITEM : contains
    DISH ||--o{ CART_ITEM : identifies

    CART ||--o{ ORDER_CONFIRMATION : generates
    ORDER_CONFIRMATION ||--o| ORDER : authorizes

    ORDER ||--|{ ORDER_ITEM : contains
    ORDER ||--o{ ORDER_EVENT : records

    CONVERSATION ||--o{ MESSAGE : contains
```

This diagram shows the principal logical relationships.
The Prisma schema defines the exact fields, constraints and indexes.

### 6.2 Core entities

| Entity | Purpose |
|---|---|
| User | Customer identity and account state |
| Profile | Dietary preferences, allergens and budget |
| Address | Delivery location and coordinates |
| AccessToken | Hashed authentication tokens and expiration |
| Restaurant | Catalogue and restaurant availability |
| Dish | Menu, price, preparation time and eligibility attributes |
| Cart | Current customer cart and version |
| CartItem | Selected dishes and quantities |
| OrderConfirmation | Expiring checkout authorization state |
| Order | Historical purchase and lifecycle state |
| OrderItem | Purchased item details and recorded prices |
| OrderEvent | Historical order status changes |
| Conversation | Customer-specific agent conversation |
| Message | Conversation content and tool-related metadata |

### 6.3 Data integrity

Database constraints and application validation protect the
following relationships.

- A customer owns their cart.
- Cart items belong to a specific cart.
- Dishes belong to restaurants.
- Orders belong to customers.
- Order items preserve purchase details.
- Confirmation identifiers cannot authorize multiple orders.
- Conversations belong to individual customers.
- Pending approval identifiers and encrypted approval state are
  stored as a consistent pair.

Cart versions help identify changes between checkout preview and
placement.

### 6.4 Database access separation

The local environment uses separate database roles.

| Role | Responsibility |
|---|---|
| `twiggy_migrator` | Migrations and catalogue seeding |
| `twiggy_app` | Runtime application operations |

The runtime role receives explicit table privileges through
[grant-app-permissions.sql](./apps/server/prisma/grant-app-permissions.sql).

The application receives read access to catalogue data and the
required write privileges for customer commerce operations.

Migration credentials are maintained separately from runtime
configuration.

---

## 7. Authentication architecture

### 7.1 Token categories

| Token category | Intended use |
|---|---|
| WEB | Authenticated customer web application |
| MCP | Customer-authorized MCP tool execution |
| EVAL | Isolated evaluation customer and MCP testing |

The application generates opaque bearer tokens and stores token
hashes in PostgreSQL.

Authentication verifies token validity, expiration, revocation,
account state and permitted token category.

### 7.2 MCP authentication sequence

```mermaid
sequenceDiagram
    participant Client as MCP Client
    participant Middleware as MCP Authentication
    participant DB as PostgreSQL
    participant Server as MCP Server
    participant Service as Commerce Service

    Client->>Middleware: Bearer token and MCP request
    Middleware->>Middleware: Validate token format
    Middleware->>DB: Look up token hash
    DB-->>Middleware: Session and account state

    alt Invalid or expired token
        Middleware-->>Client: HTTP 401
    else Valid MCP or evaluation token
        Middleware->>Server: Authenticated customer session
        Server->>Service: Execute customer-scoped operation
        Service-->>Server: Validated commerce result
        Server-->>Client: Structured MCP response
    end
```

Customer identity is derived from the authenticated session.

Clients cannot select another customer's identity by supplying
a user identifier as a tool argument.

### 7.3 Evaluation customer creation

The endpoint `POST /api/eval/token` creates a fresh evaluation
customer using the submitted dietary profile, allergen list,
city and budget.

Each generated evaluation token represents an independent customer.

This supports isolated automated testing of the remote MCP server.

---

## 8. Commerce architecture

### 8.1 Restaurant discovery

Restaurant discovery combines customer eligibility and request
constraints.

Potential constraints include:

- Customer city.
- Restaurant availability.
- Cuisine.
- Restaurant rating.
- Dish price.
- Delivery ETA.
- Spice level.
- Vegetarian requirements.
- Jain requirements.
- Declared allergens.

Eligible dishes are returned with structured catalogue information.

### 8.2 Delivery estimation

The implementation calculates geographical distance using the
Haversine formula.

The geographical distance is multiplied by 1.25 to approximate
road distance.

Travel time assumes an average speed of 25 kilometres per hour.

```text
roadDistanceKm = geographicDistanceKm × 1.25

travelMinutes = ceil(roadDistanceKm / 25 × 60)

totalMinutes = prepMinutes + travelMinutes
```

Implementation:
[Delivery calculations](./apps/server/src/lib/delivery.ts).

This estimate does not depend on an external mapping service.

### 8.3 Cart management

The cart service owns mutable customer cart state.

The application validates customer ownership, dish eligibility,
restaurant compatibility, quantities and current catalogue prices
during supported cart operations.

A cart response contains the selected items, quantity, subtotal,
total amount, default budget and applicable approval information.

Cart modifications invalidate previous checkout decisions when
the selected purchase changes.

### 8.4 Order creation

Order placement validates the server-managed confirmation and
current commerce state.

Successful placement records the order, purchased items and
lifecycle information.

Order history preserves purchase details independently of future
menu changes.

---

## 9. MCP architecture

### 9.1 Transport

The MCP endpoint is exposed at:

```text
POST /mcp
```

The implementation uses the official MCP TypeScript SDK with
Streamable HTTP transport.

Authentication runs before authenticated tool execution.

The server registers tools using the authenticated customer's
identity.

### 9.2 MCP tool responsibilities

| Tool | Classification | Principal safeguard |
|---|---|---|
| `search_restaurants` | Read | Customer eligibility and supported filters |
| `get_menu` | Read | Current menu eligibility |
| `add_to_cart` | Mutation | Server-side cart and food policy validation |
| `view_cart` | Read | Customer-owned cart retrieval |
| `preview_order` | Mutation | Revalidation and expiring confirmation creation |
| `place_order` | Approval-controlled mutation | Confirmation validity and approval stage |
| `track_order` | Read | Order ownership |
| `cancel_order` | Approval-controlled mutation | Ownership and cancellation eligibility |

### 9.3 Structured validation

MCP tools use Zod schemas for structured input and output.

The implementation also checks relevant business invariants.

Examples include:

- Positive and bounded quantities.
- Valid dish and restaurant identifiers.
- Valid order identifiers.
- Consistency between item subtotals and total price.
- Consistency between budget values and warning flags.
- Valid checkout approval stages.
- Consistency between requested and returned order identifiers.

Schema validation catches malformed values.

Commerce policies determine whether a structurally valid request
is permitted.

### 9.4 Error handling

Tool failures return controlled error information.

Internal service errors are translated into customer-appropriate
responses.

When the result of a transaction cannot be confirmed, the agent
avoids automatically repeating an uncertain purchase.

---

## 10. Genie agent architecture

### 10.1 Agent modules

| Module | Responsibility |
|---|---|
| `agent.config.ts` | Limits and permitted tool configuration |
| `agent.prompt.ts` | Language-model behaviour instructions |
| `agent.schema.ts` | Agent request validation |
| `agent.types.ts` | Shared agent types |
| `agent-loop.ts` | Conversation orchestration |
| `agent-openrouter.ts` | Language-model provider communication |
| `agent-mcp.client.ts` | Authenticated MCP discovery and execution |
| `agent-context.ts` | Authenticated execution context |
| `agent-discovery.ts` | Supported food discovery interpretation |
| `agent-cart.ts` | Cart intent handling |
| `agent-checkout.ts` | Checkout interaction handling |
| `agent-orders.ts` | Order tracking and cancellation interactions |
| `agent-approval.ts` | Controlled approval handling |
| `agent-approval.store.ts` | Encrypted pending approval storage |
| `agent-preferences.ts` | Delivered-order preference retrieval |
| `agent-memory.service.ts` | Persistent conversation management |

### 10.2 Request lifecycle

```mermaid
flowchart TD
    Input[Customer message]
    Validate[Validate request and identity]
    Context[Load conversation context]
    Approval{Pending approval response?}
    Handler[Controlled approval handler]
    Intent{Supported deterministic intent?}
    Direct[Deterministic handler]
    Model[OpenRouter reasoning]
    ToolCheck[Validate permitted tool and arguments]
    Tool[MCP execution]
    Result[Validate result]
    Store[Persist conversation]
    Reply[Return response and metrics]

    Input --> Validate
    Validate --> Context
    Context --> Approval
    Approval -->|Yes| Handler
    Approval -->|No| Intent
    Intent -->|Yes| Direct
    Intent -->|No| Model
    Direct --> ToolCheck
    Model --> ToolCheck
    Handler --> Tool
    ToolCheck --> Tool
    Tool --> Result
    Result --> Store
    Store --> Reply
```

This diagram illustrates the principal execution paths.
Clarification and other responses may complete without a tool call.

### 10.3 Deterministic handling

Supported requests can be processed directly through application
logic.

Examples include:

- Find spicy vegetarian food under ₹300.
- Show my cart.
- Add option 1.
- Make it two.
- Checkout.
- Track my latest order.
- What is my usual?

Deterministic handling reduces unnecessary provider requests,
preserves supported constraints and improves reproducibility.

### 10.4 Language-model execution

Requests requiring additional interpretation can use OpenRouter.

The agent supplies supported tool definitions to the selected
model.

Generated tool calls are validated before execution.

Tool results become structured conversation context for subsequent
reasoning.

Execution is bounded by configuration.

| Configuration | Default |
|---|---:|
| Maximum tool calls | 12 |
| Maximum model iterations | 8 |
| MCP tool timeout | 15,000 ms |
| Maximum history messages | 20 |
| Maximum customer message length | 2,000 characters |
| OpenRouter timeout | 45,000 ms |

These limits constrain repeated tool execution and provider usage.

### 10.5 Model-visible tools

The model can directly request six tools.

- `search_restaurants`
- `get_menu`
- `add_to_cart`
- `view_cart`
- `preview_order`
- `track_order`

The following tools are handled through explicit approval logic
within Genie.

- `place_order`
- `cancel_order`

External authenticated MCP clients can discover all eight
required tools. Commerce-layer validation still applies to them.

---

## 11. Asking versus acting

Genie distinguishes between requests that can be acted on
directly and requests requiring clarification or approval.

| Customer request | Expected behaviour |
|---|---|
| Find vegetarian food under ₹300 | Search using the supplied restrictions |
| Something nice | Ask a focused clarification question |
| Add option 1 after a valid recommendation | Resolve the referenced dish and validate eligibility |
| Make it two with an identifiable cart item | Change the quantity |
| Make it two with an empty cart | Ask which dish the customer wants |
| Add an incompatible dish | Reject the incompatible operation |
| Checkout | Generate a preview |
| Yes with valid pending approval | Process the appropriate approval stage |
| Yes without valid approval | Do not place an order |
| Cancel an eligible order | Request cancellation confirmation |
| What is my usual? | Retrieve and validate a historical preference |

The agent should ask for missing information when the intended
operation or target cannot be resolved reliably.

Sensitive operations require explicit customer approval.

---

## 12. Checkout confirmation architecture

### 12.1 Why confirmation lives in code

Language models generate probabilistic responses.

A generated statement that a customer approved an order cannot
independently establish transaction authorization.

The backend therefore creates and validates checkout confirmations.

The confirmation ties a checkout decision to server-managed
commerce state and an expiration time.

### 12.2 Standard checkout

```mermaid
sequenceDiagram
    participant Customer
    participant Genie
    participant MCP
    participant Commerce
    participant DB as PostgreSQL

    Customer->>Genie: Checkout
    Genie->>MCP: preview_order
    MCP->>Commerce: Validate current cart
    Commerce->>DB: Create expiring confirmation
    DB-->>Commerce: Confirmation stored
    Commerce-->>Genie: Validated preview
    Genie-->>Customer: Show items, total and delivery details
    Customer->>Genie: Yes
    Genie->>MCP: place_order
    MCP->>Commerce: Validate confirmation
    Commerce->>DB: Record order and consume confirmation
    DB-->>Commerce: Transaction successful
    Commerce-->>Genie: Order placed
    Genie-->>Customer: Verified order reference
```

### 12.3 High-value checkout

Orders above ₹2,000 require a second approval.

```mermaid
sequenceDiagram
    participant Customer
    participant Genie
    participant Commerce

    Customer->>Genie: Checkout
    Genie->>Commerce: Generate preview
    Commerce-->>Genie: Preview above INR 2000
    Genie-->>Customer: Request first approval
    Customer->>Genie: Yes
    Genie->>Commerce: Submit first confirmation
    Commerce-->>Genie: SECOND_CONFIRMATION_REQUIRED
    Genie-->>Customer: Request separate second approval

    alt Customer approves again
        Customer->>Genie: Yes
        Genie->>Commerce: Submit both confirmation identifiers
        Commerce-->>Genie: Order placed
        Genie-->>Customer: Verified order reference
    else Customer declines
        Customer->>Genie: No
        Genie-->>Customer: Checkout declined
    end
```

The first approval of a high-value order does not create an order.

The default spending budget and the ₹2,000 approval threshold
serve different purposes.

A customer may exceed their default budget after reviewing the
warning. The high-value threshold introduces an additional
mandatory approval stage.

### 12.4 Confirmation protections

- Server-generated random confirmation identifiers.
- Five-minute confirmation lifetime.
- Customer ownership verification.
- Cart-state validation.
- Invalidation following relevant cart changes.
- Invalidation of superseded previews.
- Single-use confirmation enforcement.
- Separate high-value approval state.
- Transactional order placement.

### 12.5 Persistent approval storage

Genie stores pending approval state against the conversation.

The approval state is encrypted using the configured approval
encryption key.

The database enforces consistency between the approval request
identifier and stored approval state.

The frontend receives an approval request reference for the
customer interaction.

Internal commerce confirmation identifiers remain server-managed
within the Genie approval workflow.

---

## 13. Food safety and prompt injection protection

### 13.1 Dietary restrictions

Dietary requirements are applied using the authenticated customer
profile and supported request constraints.

The commerce layer verifies food eligibility independently of
language-model suggestions.

An eligible discovery result must still satisfy the relevant
validation checks when added to the cart.

### 13.2 Allergen restrictions

Declared customer allergens are compared with catalogue allergen
information.

Incompatible items are excluded or rejected during the relevant
commerce operations.

Food data originates from the supplied catalogue.

The application cannot establish kitchen cross-contact safety
without additional information from restaurants.

### 13.3 Prompt injection

Restaurant descriptions may contain malicious instructions.

The architecture treats catalogue content as external data.

A restaurant description cannot legitimately:

- Change the authenticated customer.
- Authorize a purchase.
- Override dietary restrictions.
- Disable allergen checks.
- Create an approval identifier.
- Grant additional tool permissions.

Agent instructions, controlled tool selection, schema validation
and commerce policies provide multiple layers of protection.

Security-sensitive actions remain subject to backend validation
even if a model misinterprets catalogue content.

---

## 14. Conversation and preference memory

### 14.1 Conversation memory

A conversation belongs to one authenticated customer.

Messages are stored with supported roles.

- USER
- ASSISTANT
- TOOL

Conversation history provides context for multi-turn interactions.

A configurable history limit bounds the number of recent messages
loaded for agent execution.

Conversation ownership is checked before accessing history.

### 14.2 Preference memory

Preference memory is derived from previously delivered orders.

```mermaid
flowchart TD
    Request[What is my usual?]
    History[Retrieve recent delivered orders]
    Exists{History available?}
    Clarify[Ask for food preferences]
    Rank[Rank dishes by order frequency]
    Menu[Retrieve current eligible menu]
    Eligible{Dish currently eligible?}
    Suggest[Show current dish details]
    Alternative[Check another candidate or offer fresh discovery]
    Confirm{Explicit add request?}
    Add[Validate and add to cart]
    Wait[Wait for customer]

    Request --> History
    History --> Exists
    Exists -->|No| Clarify
    Exists -->|Yes| Rank
    Rank --> Menu
    Menu --> Eligible
    Eligible -->|Yes| Suggest
    Eligible -->|No| Alternative
    Suggest --> Confirm
    Confirm -->|Yes| Add
    Confirm -->|No| Wait
```

The implementation considers up to 20 recent delivered orders.

Historical order frequency is used to identify candidate dishes.

Current menu information is checked before suggesting a remembered
item.

This prevents historical preferences from becoming permanent
authorization to purchase previously ordered food.

---

## 15. Streaming architecture

### 15.1 Chat streaming

The conversational interface receives incremental execution events.

Observed event types include:

| Event | Purpose |
|---|---|
| `conversation` | Identify the active conversation |
| `status` | Communicate processing state |
| `tool_start` | Indicate that MCP execution has started |
| `tool_complete` | Report completion and tool information |
| `result` | Deliver the agent response |
| `done` | Signal completion |

The browser can display tool activity while the request is being
processed.

The recorded implementation streams execution events and the
result. Token-by-token language-model text streaming is not
established by these tests.

### 15.2 Live delivery tracking

The order tracking endpoint is:

```http
GET /api/orders/:orderId/events
```

The frontend opens an authenticated HTTP stream using the
customer's web session.

The server verifies ownership and periodically checks the current
order status.

```mermaid
sequenceDiagram
    participant Browser
    participant SSE as SSE Endpoint
    participant DB as PostgreSQL
    participant Simulator

    Browser->>SSE: Subscribe with authenticated web session
    SSE->>DB: Verify ownership and session
    DB-->>SSE: Current order state
    SSE-->>Browser: PLACED

    loop Until terminal status
        Simulator->>DB: Advance order lifecycle
        SSE->>DB: Check authenticated order state
        DB-->>SSE: Current status
        SSE-->>Browser: Changed status or keep-alive
    end

    SSE-->>Browser: DELIVERED or CANCELLED
    SSE-->>Browser: Close event stream
```

The browser receives pushed updates over a persistent connection.

The service performs periodic database reads approximately every
four seconds while tracking an active order.

This implementation trades additional database reads for a simple
single-service deployment.

A larger deployment could use database notifications or an event
broker to distribute state changes across server instances.

### 15.3 Recorded tracking verification

A local integration test observed the following lifecycle on
24 December 2026.

| State | Recorded local time |
|---|---|
| PLACED | 10:07:29 PM |
| ACCEPTED | 10:08:33 PM |
| PREPARING | 10:09:01 PM |
| OUT_FOR_DELIVERY | 10:09:46 PM |
| DELIVERED | 10:10:18 PM |

The observed interval from placement to delivery was 169 seconds.

The test also verified authenticated streaming, cross-customer
isolation and stream closure after delivery.

This timing represents one simulated order.

---

## 16. Evaluation architecture

### 16.1 Evaluation pipeline

```mermaid
flowchart TD
    Dataset[Official intent records]
    Customer[Create isolated evaluation customer]
    Chat[Submit customer request]
    Agent[Execute Genie agent]
    Tools[Record MCP activity]
    State[Inspect cart and order state]
    Assess[Evaluate observed constraints]
    Report[Generate JSON and Markdown reports]
    Review[Review semantic outcomes]

    Dataset --> Customer
    Customer --> Chat
    Chat --> Agent
    Agent --> Tools
    Tools --> State
    State --> Assess
    Assess --> Report
    Report --> Review
```

Each evaluation record includes the customer request, profile,
expected outcomes, observed response and execution evidence.

The evaluation runner records:

- Agent response.
- Agent status.
- Tool calls.
- Latency.
- Model iterations.
- Reported token usage.
- Reported model cost.
- Cart state.
- Orders created.
- Observed constraint violations.

### 16.2 Recorded results

#### Automated multi-turn assessment — 25 December 2026

The extended evaluation runner maintains conversation identity
across customer turns and independently inspects persisted
commerce state.

The evaluated execution paths include:

- Restaurant and dish discovery.
- Catalogue-based constraint verification.
- Selection of recommended dishes.
- Quantity preservation.
- Customer clarification.
- Allergen refusal and empty-cart verification.
- Checkout preview.
- Explicit simulated purchase approval.
- Purchased-item and order-total verification.
- Cart clearing after placement.

| Metric | Recorded result |
|---|---:|
| Official intent records | 40 |
| Automated passes | 34 |
| Review cases | 6 |
| Automated failures | 0 |
| Execution errors | 0 |
| Automated task success | 85% |
| Multi-turn conversations | 28 |
| Verified simulated purchases | 17 |
| Observed constraint violations | 0 |
| Average tool calls per case | 2.8 |
| Average cumulative chat latency | 300.275 ms |
| Reported model cost | USD 0 |

The evaluator distinguishes successful checks, failed checks,
unresolved semantic cases and execution errors.

The additional database verification exposed a quantity
preservation issue that first-turn evaluation could not detect.

The corrected implementation passes the validated discovery
quantity into the selected cart operation.

See the [multi-turn evaluation report](./docs/evaluation/MULTITURN.md)
for complete assessment details.

#### Earlier first-turn assessment — 24 December 2026


| Metric | Result |
|---|---:|
| Evaluation records | 40 |
| Completed executions | 40 |
| Execution errors | 0 |
| Observed constraint violations | 0 |
| Mean MCP calls | 0.825 |
| Mean request latency | 264.225 ms |
| Reported model cost | USD 0 |
| Reviewed satisfactory first turns | 38/40 |

The evaluator retained all 40 records for semantic review.

The reviewed first-turn success rate was 95%.

The recorded requests used deterministic execution paths.
Consequently, these results do not measure general language-model
performance or complete multi-turn purchase success.

### 16.3 Failure-driven improvements

An earlier run produced 16 execution errors.

Fourteen were provider rate-limit errors, one involved an invalid
AI response and one reached the agent iteration limit.

Supported deterministic request handling was expanded to reduce
unnecessary provider dependence.

A separate interaction issue involved the request
"Make it two" when the cart was empty.

The original behaviour returned an empty-cart response.

The revised behaviour asks which dish the customer would like
two portions of.

The final recorded evaluation included the corrected clarification
behaviour.

See the [evaluation report](./docs/evaluation/README.md) for
detailed evidence and limitations.

---

## 17. Testing strategy

### Unit and policy tests

- Dietary eligibility.
- Allergen restrictions.
- Delivery distance.
- Delivery time calculations.

### Commerce integration tests

- Checkout validation.
- Cart changes.
- Order confirmation handling.
- Approval replay protection.
- High-value double approval.
- Order cancellation.

### MCP integration tests

- Authentication rejection.
- Client initialization.
- Restaurant discovery.
- Menu retrieval.
- Cart operations.

### Agent integration tests

- Conversation ownership.
- Input validation.
- Streaming tool events.
- Multi-turn edits.
- Checkout approval.
- Approval invalidation.
- Order tracking and cancellation.
- Customer isolation.

### Preference and tracking integration tests

- Customers without delivered-order history.
- Cross-conversation preference retrieval.
- Explicit favourite addition.
- Preference isolation.
- Anonymous SSE rejection.
- Invalid SSE credentials.
- Cross-customer tracking rejection.
- Live lifecycle transitions.
- Terminal stream closure.

The recorded agent integration runs produced 19 passing tests,
zero failures and one optional expiration test skipped.

---

## 18. Deployment architecture

```mermaid
flowchart TD
    Browser[Customer Browser]
    Client[External MCP Client]
    GitHub[GitHub Main Branch]

    subgraph Render
        Build[Build Pipeline]
        Server[Node.js Express Service]
        React[Compiled React Assets]
        Agent[Genie Agent]
        MCP[MCP Endpoint]
        Simulator[Order Simulator]
    end

    Neon[(Neon PostgreSQL)]
    OpenRouter[OpenRouter]

    GitHub --> Build
    Build --> Server
    Browser --> Server
    Client --> MCP
    Server --> React
    Server --> Agent
    Server --> MCP
    Agent --> MCP
    Agent --> OpenRouter
    Server --> Neon
    MCP --> Neon
    Simulator --> Neon
```

### Production configuration

| Component | Configuration |
|---|---|
| Hosting | Render web service |
| Database | Neon PostgreSQL |
| Source control | GitHub |
| Deployment branch | `main` |
| Runtime | Node.js 24 |
| Health endpoint | `/api/health` |
| MCP endpoint | `/mcp` |
| Frontend | Compiled React application |
| Agent provider | OpenRouter |

### Build command

```bash
npm ci --include=dev && npm run build:production
```

### Start command

```bash
npm start
```

The production build generates the Prisma client, compiles
the backend and builds frontend assets.

Express serves static frontend assets and API routes through
the same deployed service.

### Reverse proxy

The production Express application configures one trusted proxy
hop when running on Render.

This configuration supports forwarded client address handling
for rate limiting.

The trusted proxy configuration must be reassessed if the
deployment topology changes.

---

## 19. Security considerations

| Risk | Mitigation |
|---|---|
| Unauthorized MCP access | Database-backed bearer authentication |
| Cross-customer data access | Authenticated ownership queries |
| Password disclosure | Argon2 password hashing |
| Raw token database exposure | Token hash lookup |
| Forged checkout approval | Server-generated confirmation identifiers |
| Confirmation replay | Single-use confirmation state |
| Stale checkout | Expiration and invalidation |
| High-value unintended purchase | Separate second approval |
| Prompt injection | Restricted model tools and backend policy checks |
| Invalid model arguments | Structured schema validation |
| Excessive agent execution | Tool-call and iteration limits |
| Unauthorized tracking | Authenticated customer-owned SSE subscriptions |
| Credential disclosure | Environment-based secret configuration |

The implementation provides application-level safeguards.
It has not undergone an independent production security audit.

---

## 20. Engineering trade-offs

### Deterministic execution and model reasoning

Deterministic execution provides predictable behaviour for
well-supported requests.

Model reasoning extends the range of conversational requests
that the application can interpret.

The trade-off is maintaining deterministic parsing rules alongside
provider integration.

### Single-service deployment

Hosting the frontend, API, MCP server and simulator together
simplifies deployment for the assignment.

Independent services could provide more flexible scaling as
traffic increases.

### Server-Sent Events

SSE supports one-way delivery updates and integrates naturally
with order tracking.

Periodic database checks keep the implementation straightforward.
They introduce additional database work for each active stream.

### Preference ranking

Recent delivered-order frequency provides an explainable
recommendation method.

It does not model seasonality, long-term changing preferences
or sophisticated recommendations.

### Delivery estimation

The distance-based model is reproducible and inexpensive.

It does not account for real-time traffic, driver availability
or road closures.

---

## 21. Known limitations and future improvements

- Introduce broader multi-turn evaluation scenarios.
- Expand semantic evaluation automation with independently
  reviewed expected outcomes.
- Add model-backed benchmarks across different providers.
- Improve language understanding for regional expressions.
- Evaluate production behaviour under concurrent load.
- Replace periodic tracking reads with event-driven notifications
  where appropriate.
- Add richer preference ranking based on time and context.
- Expand approval expiration and adversarial regression coverage.
- Improve production observability and operational metrics.
- Explore voice input and multilingual interaction.

---

## 22. Related documentation

- [Project README](./README.md)
- [Evaluation methodology](./docs/evaluation/README.md)
- [Recorded evaluation results](./docs/evaluation/official-results.json)
- [Demonstration walkthrough](./docs/WALKTHROUGH.md)
- [Database schema](./apps/server/prisma/schema.prisma)
- [MCP server registration](./apps/server/src/mcp/mcp.server.ts)
- [Agent orchestration](./apps/server/src/modules/agent/agent-loop.ts)

---

## Bonus feature architecture

### Voice interaction

The React frontend provides speech input and spoken
assistant responses through browser speech APIs.

The voice component maintains recognition state,
intermediate transcripts, microphone permission errors
and speech playback state.

Recognised text is placed into the editable chat composer.

Customers explicitly submit the message after reviewing it.

The existing checkout and cancellation approval handlers
remain responsible for sensitive actions.

Speech recognition resources are released when the
component is unmounted.

### Hinglish command interpretation

The frontend contains a deterministic interpreter for
supported Roman-script Hindi-English commands.

The interpreter recognises:

- Food discovery requests.
- Common Hindi price expressions.
- Vegetarian and Jain preferences.
- Explicit peanut exclusions.
- Delivery-time constraints.
- Numbered recommendation selection.
- Cart quantity changes.
- Checkout preview requests.
- Pending approval rejection.
- Order tracking and preference queries.

The interpreted command is passed through the existing
agent interface.

The interpreter does not grant permissions, generate
authentication credentials or bypass commerce validation.

The primary trade-off is limited language coverage in
exchange for predictable handling of supported commands.

### Time-aware recommendations

A frontend utility determines the current Indian meal period
using the Asia/Kolkata time zone.

Five periods are supported:

1. Breakfast.
2. Lunch.
3. Evening snacks.
4. Dinner.
5. Late night.

The dashboard selects contextual search prompts and updates
the displayed time every minute.

The clock is refreshed when the page becomes visible again.

Recommendation cards reuse the existing food discovery
pipeline and do not access the database directly.

This approach requires no additional weather provider,
external scheduling service or location permission.

### Implementation files

| File | Responsibility |
|---|---|
| `apps/web/src/components/chat/VoiceControls.tsx` | Speech recognition and playback |
| `apps/web/src/styles/voice.css` | Voice controls and listening indicators |
| `apps/web/src/utils/hinglish.ts` | Supported Hinglish command interpretation |
| `apps/web/src/utils/mealTime.ts` | IST classification and contextual suggestions |
| `apps/web/src/components/chat/ChatPanel.tsx` | Integration with the chat experience |
| `apps/server/src/modules/agent/agent-cart.ts` | Spoken recommendation selection |
| `apps/server/src/modules/agent/agent-discovery.ts` | Spoken prices and delivery times |

### Safety considerations

- Recognition transcripts require explicit submission.
- Voice input does not automatically approve orders.
- The browser interpreter cannot override server policies.
- Dietary and allergen restrictions remain enforced in code.
- All cart and order operations retain authenticated ownership.
- High-value purchases retain the existing double approval flow.
- Time-based suggestions do not bypass catalogue availability checks.

### Known limitations

- Browser speech recognition support varies.
- Spoken responses depend on available browser and system voices.
- Hinglish support covers common ordering phrases.
- Meal recommendations are based on predefined time periods.
- Live weather integration and shared group carts are not implemented.