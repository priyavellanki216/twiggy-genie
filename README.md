# Twiggy Genie

### Conversational food ordering through the Model Context Protocol

Twiggy Genie is a food ordering platform that connects a commerce
backend, an authenticated remote MCP server and a conversational
web assistant.

Customers can discover restaurants, explore menus, manage their
cart, review purchases and track orders using natural language.

The platform uses server-side validation to enforce dietary
restrictions, allergen exclusions, customer isolation and explicit
checkout approval.

Built for India AI Open — Round 2, AI Engineer (Build).

---

## Live application

| Resource | URL |
|---|---|
| Web application | [Open Twiggy Genie](https://twiggy-genie-xp3m.onrender.com) |
| MCP endpoint | [Remote MCP server](https://twiggy-genie-xp3m.onrender.com/mcp) |
| Health endpoint | [API health](https://twiggy-genie-xp3m.onrender.com/api/health) |
| Evaluation token endpoint | `POST https://twiggy-genie-xp3m.onrender.com/api/eval/token` |
| GitHub repository | [Source code](https://github.com/priyavellanki216/twiggy-genie) |

The application runs on a free Render instance. The first request
after inactivity may take 50 seconds or longer while the service
starts.

Orders are simulated. No real purchase, payment or delivery occurs.

---
## Reviewer access and test logins

### Public application

[Launch Twiggy Genie](https://twiggy-genie-xp3m.onrender.com)

The application supports self-service registration. Each reviewer can
create an independent test account with an isolated profile, cart,
conversation history and simulated orders.

### Create a test account

1. Open the public application in an incognito browser window.
2. Select **Create account**.
3. Enter a name and a unique test email address.
4. Choose a password containing 15 to 128 characters.
5. Complete the dietary profile.
6. Enter a fictional delivery address.
7. Open the Genie dashboard.

Suggested test profile:

| Field | Suggested value |
|---|---|
| Name | Twiggy Reviewer |
| Email | A unique reviewer-controlled email |
| Password | A unique password of 15 to 128 characters |
| City | Bengaluru |
| Dietary preference | Vegetarian |
| Allergens | Peanut |
| Default budget | ₹500 |
| Address label | Home |
| Delivery address | Example Apartment 101, Main Road |

After registration, sign out and sign back in using the same
credentials to verify account persistence.

No shared passwords or production credentials are published in
this repository.

### Suggested reviewer conversation

Send the following messages one at a time.

```text
Find spicy vegetarian food under 300 rupees that arrives within 30 minutes. I am allergic to peanuts.
```

```text
Add option 1
```

```text
Make it two
```

```text
Show my cart
```

```text
Checkout
```

Review the restaurant, quantity, total, delivery estimate and
budget warning before responding.

```text
No
```

The checkout should be declined and the cart should remain intact.

To demonstrate simulated order placement, request checkout again
and explicitly approve the displayed preview.

### Additional demonstration scenarios

| Scenario | Customer message | Expected behaviour |
|---|---|---|
| Food discovery | Find spicy vegetarian food under 300 | Filter eligible dishes |
| Quantity editing | Make it two | Update the cart quantity when the target is clear |
| Ambiguous request | Something nice | Ask for clarification |
| Cart inspection | Show my cart | Display current items and total |
| Checkout | Checkout | Present an order preview |
| Rejection | No | Decline pending approval |
| Tracking | Track my latest order | Retrieve the customer's order status |
| Preference memory | What is my usual? | Use eligible delivered-order history or ask for clarification |
| Favourite addition | Add my usual | Add an eligible remembered favourite when available |

### Automated evaluator access

Automated clients can create a fresh evaluation customer using:

```http
POST /api/eval/token
Content-Type: application/json
```

```json
{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

The response contains a bearer token.

```json
{
  "token": "<generated-evaluation-token>"
}
```

Use the generated token when connecting to the remote MCP endpoint.

```http
Authorization: Bearer <generated-evaluation-token>
```

The evaluation customer is created with a simulated delivery address
and an independent cart.

Supported dietary values:

- `veg`
- `jain`
- `eggetarian`
- `nonveg`

Supported cities:

- Bengaluru
- Mumbai
- Delhi
- Hyderabad
- Chennai
- Pune

Supported allergen identifiers:

- `peanut`
- `tree_nut`
- `dairy`
- `gluten`
- `soy`
- `egg`
- `shellfish`

Evaluation tokens are intended for automated testing and MCP access.
Keep generated tokens private.

### Hosting considerations

The public application runs on a free Render instance. Initial
requests after inactivity may experience a cold-start delay.

All orders are simulated. No real payment or delivery occurs.

---

## Example interaction

**Customer**

> Find spicy vegetarian food under ₹300 that arrives within
> 30 minutes. I am allergic to peanuts.

**Genie**

> Mysore Masala Dosa (Regular) — Sweet Corner 85<br>
> ₹272 | 20 minutes | Spice 4/5<br>
> Listed allergens — None listed<br>
>
> Cross-contact information is unavailable.
>
> Which option would you like to choose?

**Customer**

> Add option 1.

**Customer**

> Make it two.

**Genie**

> Mysore Masala Dosa (Regular) × 2<br>
> Cart total — ₹544<br>
> Default budget — ₹500<br>
> Budget exceeded by ₹44.

**Customer**

> Checkout.

Genie presents the order preview and waits for explicit approval
before submitting the simulated order.

This example illustrates a tested Bengaluru ordering flow.
Available recommendations depend on the customer profile,
delivery location and catalogue.

---

## Features

### Commerce platform

- Customer registration and login.
- Delivery address management.
- Dietary preferences and allergen restrictions.
- Configurable default spending budget.
- Restaurant search and menu discovery.
- Distance-based delivery estimates.
- Cart additions, quantity changes and removal.
- Checkout previews with expiring confirmations.
- Simulated order lifecycle and cancellation.
- Customer-specific order history.

### Genie conversational assistant

- Natural-language food discovery.
- Multi-turn cart editing.
- Named dish and cuisine discovery.
- Clarification for ambiguous requests.
- Streaming chat events.
- Visible MCP tool activity.
- Live cart and budget panel.
- Persistent conversation history.
- Explicit checkout and cancellation approvals.
- Preference memory derived from delivered orders.
- Live order tracking inside the conversation.

### Safety controls

- Server-enforced customer ownership.
- Dietary and allergen eligibility checks.
- Closed restaurant restrictions.
- Confirmation expiration and invalidation.
- Protection against confirmation replay.
- Additional approval for orders above ₹2,000.
- Restricted model-visible tools.
- Validation of untrusted catalogue data.
- Schema-validated MCP inputs and outputs.

---

## Assignment coverage

| Requirement | Implementation |
|---|---|
| M1 — Authentication and profiles | Customer accounts, addresses, dietary profiles and isolated commerce data |
| M2 — Commerce API | Restaurant discovery, menus, cart, checkout and order simulation |
| M3 — MCP server | Eight authenticated tools over Streamable HTTP |
| M4 — Genie agent | Conversational ordering, multi-turn edits and explicit confirmation |
| M5 — Guardrails | Code-enforced eligibility and transaction controls |
| M6 — Evaluations | Reproducible evaluation runner covering all 40 supplied intent records |
| G1 — Streaming | Incremental chat events and readable MCP tool traces |
| G2 — Preference memory | Recommendations derived from previous delivered orders |
| G3 — Live order tracking | Authenticated Server-Sent Events displayed in chat |

---
## Bonus features

Twiggy Genie implements three additional capabilities beyond
the mandatory commerce and conversational ordering requirements.

| Feature | Implementation | Status |
|---|---|---|
| Voice ordering | Browser speech recognition and speech synthesis | Implemented |
| Hinglish ordering | Roman-script Hindi-English command interpretation | Implemented |
| Time-of-day recommendations | Contextual suggestions using Indian Standard Time | Implemented |

### 1. Voice ordering

Customers can interact with Genie through microphone input
and listen to spoken assistant responses.

The implementation uses browser speech recognition and
speech synthesis APIs.

#### How to use

1. Open the Genie dashboard in a compatible browser.
2. Select **Speak**.
3. Allow microphone access.
4. Speak a food request.
5. Review the recognised transcript.
6. Press Send.
7. Select **Read aloud** to listen to Genie's response.

Example voice conversation:

```text
Find spicy vegetarian food under three hundred rupees
that arrives within thirty minutes.
```

```text
Add option one
```

```text
Make it two
```

```text
Show my cart
```

```text
Checkout
```

```text
No
```

The voice interface supports editable transcripts and
explicit submission.

Speech recognition never automatically confirms an order.

Spoken prices, common delivery-time expressions and
numbered recommendation selections are supported by
the conversational parsers.

#### Voice limitations

- Microphone permission is required.
- Speech recognition support varies between browsers.
- Some browsers use external speech recognition services.
- Recognition accuracy depends on language, pronunciation
  and background noise.
- Text ordering remains available when voice recognition
  is unavailable.

### 2. Hinglish conversational ordering

Genie supports common Roman-script Hindi and English
ordering expressions.

A deterministic frontend interpreter converts supported
Hinglish phrases into existing agent commands.

The interpreted command is displayed before submission.

| Hinglish request | Interpreted behaviour |
|---|---|
| Mujhe kuch spicy khana chahiye | Discover spicy dishes |
| 300 ke andar veg khana dikhao | Vegetarian food under ₹300 |
| Mujhe teen sau ke andar spicy veg khana chahiye | Spicy vegetarian food under ₹300 |
| 30 minute mein delivery chahiye | Delivery within 30 minutes |
| Pehla option add karo | Add the first recommendation |
| Doosra option add karo | Add the second recommendation |
| Isko do kar do | Change quantity to two |
| Mera cart dikhao | Retrieve the cart |
| Paneer ko kam spicy kar do | Request a milder paneer replacement |
| Mera usual dikhao | Retrieve delivered-order preferences |
| Checkout karo | Request checkout preview |
| Nahi | Decline a pending confirmation |
| Mera order track karo | Track the latest order |

#### Combined constraint example

```text
Mujhe 300 ke andar spicy veg khana chahiye,
30 minute mein, bina peanut ke
```

The supported interpretation is:

```text
Find spicy vegetarian food under 300 rupees
within 30 minutes without peanuts
```

The backend continues to enforce authenticated dietary
restrictions, allergen exclusions, cart eligibility and
checkout approvals.

Unsupported phrases are preserved for normal agent
processing.

The current implementation supports a defined vocabulary
and command structure. Responses are primarily in English.

### 3. Time-of-day food recommendations

The welcome dashboard adapts to Indian Standard Time using
the Asia/Kolkata time zone.

| Time in IST | Meal period | Example recommendations |
|---|---|---|
| 05:00–10:59 | Breakfast | Light breakfast and South Indian breakfast |
| 11:00–15:59 | Lunch | Lunch under ₹300 and healthy cuisine |
| 16:00–18:59 | Evening snacks | Quick bites and street food |
| 19:00–22:59 | Dinner | Dinner under ₹400 and North Indian cuisine |
| 23:00–04:59 | Late night | Mild meals and desserts |

The dashboard provides:

- Time-aware greetings.
- A current meal-period badge.
- An Indian Standard Time clock.
- Two contextual recommendation cards per period.
- Automatic time refresh.
- Existing general food discovery shortcuts.

Selecting a recommendation sends a real discovery request
through the existing agent.

Restaurant availability, dietary suitability, allergen
exclusions and applicable search constraints are evaluated
by the backend.

Meal periods determine suggested searches. They do not
guarantee that a specific dish or restaurant is available.

#### Verification

The time-aware implementation was checked locally using:

- 12 meal-period boundary cases.
- 10 recommendation parser cases.
- TypeScript validation.
- Frontend linting.
- Production build verification.
- Browser inspection.

### Bonus feature architecture

```mermaid
flowchart TD
    V[Voice input] --> D[Editable message]
    H[Hinglish input] --> D
    D --> I[Command interpretation]
    I --> S[Explicit message submission]
    T[IST meal recommendations] --> S
    S --> G[Genie agent]
    G --> M[Authenticated MCP tools]
    M --> C[Commerce API]
    C --> P[(PostgreSQL)]
    C --> R[Verified results]
    R --> G
    G --> U[Chat and cart interface]
    U --> A[Optional spoken reply]
```

All three features reuse the existing authenticated
commerce workflow and its server-side protections.

---


## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| UI icons | Lucide React |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL |
| Hosted database | Neon |
| ORM | Prisma |
| MCP | Official Model Context Protocol TypeScript SDK |
| Model provider | OpenRouter |
| Schema validation | Zod |
| Password hashing | Argon2 |
| Streaming | Server-Sent Events |
| Testing | Node.js test runner |
| Deployment | Render |
| Repository management | npm workspaces |

---

## System architecture

```mermaid
flowchart TD
    Customer[Customer]
    Assistant[External MCP Assistant]
    Web[React Web Application]
    Agent[Genie Agent]
    Provider[OpenRouter]
    MCP[Authenticated MCP Server]
    Commerce[Commerce Services]
    Policies[Food and Checkout Policies]
    Database[(PostgreSQL)]
    Simulator[Order Simulator]
    Stream[Order Status SSE]

    Customer --> Web
    Web --> Agent
    Agent --> Provider
    Provider --> Agent
    Agent --> MCP
    Assistant --> MCP
    MCP --> Commerce
    Web --> Commerce
    Commerce --> Policies
    Commerce --> Database
    Agent --> Database
    Simulator --> Database
    Database --> Stream
    Stream --> Web
```

The commerce services enforce business rules shared by the web
application and MCP tools.

Genie combines deterministic handling of supported requests with
a tool-calling language model for requests requiring additional
reasoning.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for implementation details.

---

## Dataset

The implementation uses the official Twiggy Genie assignment
dataset.

| Dataset component | Count |
|---|---:|
| Restaurants | 120 |
| Dishes | 3,000 |
| Cities | 6 |
| Official evaluation records | 40 |

[Download the official dataset](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip)

Extract the dataset into the following directory.

```text
data/raw/twiggy_genie_v1/
├── restaurants.json
├── restaurants.csv
├── dishes.json
├── dishes.csv
├── intents.json
└── README.md
```

The seed process validates record counts, identifiers, restaurant
references and dietary classifications before committing data.

Restaurant descriptions are treated as untrusted catalogue content.

---

## MCP server

### Connection details

| Setting | Value |
|---|---|
| Transport | Streamable HTTP |
| Endpoint | `https://twiggy-genie-xp3m.onrender.com/mcp` |
| Authentication | Bearer token |
| Server name | `twiggy-genie` |
| Server version | `1.0.0` |

The MCP server exposes structured tools with typed input and
output schemas.

### Obtain an evaluation token

The evaluation endpoint creates a fresh customer with the
requested profile.

```http
POST /api/eval/token
Content-Type: application/json
```

Example request body:

```json
{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

Supported evaluation diets:

- `veg`
- `jain`
- `eggetarian`
- `nonveg`

Example response:

```json
{
  "token": "<generated-bearer-token>"
}
```

### PowerShell example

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

Write-Host "Token received:" ([bool]$Token)
```

Use the returned token in the MCP client's authorization header.

```http
Authorization: Bearer <generated-bearer-token>
```

Keep the same token throughout a multi-step ordering session.
Generating another evaluation token creates a different customer.

Never commit generated bearer tokens to source control.

### Connecting through MCP Inspector

1. Start the official MCP Inspector using a compatible Node.js runtime.
2. Select Streamable HTTP transport.
3. Enter the public MCP endpoint.
4. Configure the Authorization header with the evaluation bearer token.
5. Connect to the server.
6. List the available tools.
7. Execute `view_cart` or `search_restaurants`.

The public deployment was tested with MCP Inspector 2.20.0 using
a compatible Node.js 24.24.0 runtime.

The Inspector successfully initialized the MCP connection,
discovered all eight tools and executed `view_cart`.

The discovery check reported zero schema portability errors and
two portability warnings.

### Available MCP tools

| Tool | Purpose |
|---|---|
| `search_restaurants` | Discover eligible restaurants and matching dishes |
| `get_menu` | Retrieve an eligible restaurant menu |
| `add_to_cart` | Add dishes and perform supported cart edits |
| `view_cart` | Retrieve cart items, totals and budget information |
| `preview_order` | Validate checkout and generate an expiring confirmation |
| `place_order` | Place an explicitly confirmed order |
| `track_order` | Retrieve order status and lifecycle events |
| `cancel_order` | Cancel an eligible customer-owned order |

### Example MCP tool arguments

#### Search restaurants

```json
{
  "maxPrice": 300,
  "maxEta": 30,
  "minSpice": 4,
  "vegOnly": true
}
```

#### Add a selected dish

```json
{
  "action": "ADD",
  "dishId": "D2114",
  "quantity": 1
}
```

The dish identifier must come from an eligible search or menu
result for the authenticated customer.

#### View cart

```json
{}
```

#### Preview order

```json
{}
```

#### Place order

```json
{
  "confirmationId": "<confirmation-from-preview>"
}
```

The client must present the preview and receive customer approval
before calling `place_order`.

#### High-value second approval

```json
{
  "confirmationId": "<original-confirmation>",
  "secondApprovalId": "<second-approval-from-first-placement-request>"
}
```

The second placement request must follow a separate affirmative
customer response.

#### Track order

```json
{
  "orderId": "<customer-order-uuid>"
}
```

#### Cancel order

```json
{
  "orderId": "<customer-order-uuid>",
  "reason": "Customer requested cancellation"
}
```

The schemas returned by `tools/list` define the complete supported
arguments and validation rules.

---

## Checkout and approval flow

```mermaid
flowchart TD
    A[Customer selects food] --> B[Validate cart]
    B --> C[Generate checkout preview]
    C --> D{Customer approves?}
    D -->|No| E[Preserve cart]
    D -->|Yes| F[Validate confirmation]
    F --> G{Total above INR 2000?}
    G -->|No| H[Place order]
    G -->|Yes| I[Request second approval]
    I --> J{Second approval received?}
    J -->|No| E
    J -->|Yes| K[Validate second approval]
    K --> H
    H --> L[Start order simulation]
```

### Confirmation controls

- Checkout confirmation identifiers are generated by the backend.
- Confirmations expire after five minutes.
- Creating a new preview invalidates older previews.
- Cart changes invalidate previous checkout approval.
- Confirmations are associated with the authenticated customer.
- Used confirmations cannot place another order.
- Orders above ₹2,000 require two separate approvals.
- Declining checkout preserves the cart.

The default budget produces a spending warning. The separate
₹2,000 threshold controls additional purchase approval.

Genie handles placement and cancellation through controlled
approval handlers. These two tools are excluded from the six
tools directly available to the language model.

---

## Dietary and allergen safety

Customer eligibility is enforced in the commerce layer.

A customer with a peanut allergy should not receive an eligible
cart addition containing peanut as a listed allergen.

The application checks supported restrictions during discovery,
cart operations and checkout.

The agent communicates the limitations of the supplied allergen
data. Absence of a listed allergen does not establish that food
is free from cross-contact.

Catalogue descriptions are treated as untrusted data and cannot
grant authorization to bypass checkout or dietary policies.

---

## Delivery estimates

Delivery ETA combines dish preparation time and estimated travel
time.

The delivery calculation uses:

- Restaurant and customer coordinates.
- Haversine distance.
- A road-distance multiplier of 1.25.
- An assumed average travel speed of 25 km/h.

```text
Estimated road distance = Geographic distance × 1.25

Travel minutes = ceil(Estimated road distance / 25 × 60)

Delivery ETA = Preparation minutes + Travel minutes
```

The estimate is a simulation and does not use live traffic data.

---

## Order lifecycle

```mermaid
stateDiagram-v2
    [*] --> PLACED
    PLACED --> ACCEPTED
    ACCEPTED --> PREPARING
    PREPARING --> OUT_FOR_DELIVERY
    OUT_FOR_DELIVERY --> DELIVERED
    PLACED --> CANCELLED
    ACCEPTED --> CANCELLED
    DELIVERED --> [*]
    CANCELLED --> [*]
```

The order simulator advances orders through lifecycle states.

Cancellation is supported while the order is in `PLACED` or
`ACCEPTED`.

Completed and cancelled orders are terminal states.

### Live tracking

The web application subscribes to an authenticated SSE endpoint.

```http
GET /api/orders/:orderId/events
```

The server checks ownership and reads order status periodically.
Changed statuses are delivered over the open event stream.

The chat interface displays the order timeline without requiring
the customer to refresh the page.

The stream closes after terminal status.

---

## Preference memory

Genie derives favourite dish recommendations from the customer's
previously delivered orders.

Example requests:

- What is my usual?
- What do I usually order?
- Add my usual.

The implementation considers the most recent 20 delivered orders
and ranks dishes using historical order frequency.

Before recommending a remembered dish, Genie checks current
menu eligibility.

A recommendation does not automatically modify the cart.
The customer must explicitly request an addition.

A new customer without delivered orders receives a clarification
question instead of an invented purchase history.

---

## Repository structure

```text
twiggy-genie/
├── apps/
│   ├── server/
│   │   ├── evals/
│   │   ├── prisma/
│   │   │   ├── migrations/
│   │   │   ├── schema.prisma
│   │   │   └── grant-app-permissions.sql
│   │   ├── src/
│   │   │   ├── lib/
│   │   │   ├── mcp/
│   │   │   ├── middleware/
│   │   │   ├── modules/
│   │   │   │   ├── agent/
│   │   │   │   ├── auth/
│   │   │   │   ├── cart/
│   │   │   │   ├── eval/
│   │   │   │   ├── orders/
│   │   │   │   ├── policies/
│   │   │   │   ├── profile/
│   │   │   │   └── restaurants/
│   │   │   ├── scripts/
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   └── tests/
│   └── web/
│       ├── public/
│       └── src/
│           ├── api/
│           ├── components/
│           ├── pages/
│           ├── styles/
│           └── types/
├── data/
│   └── raw/
├── docs/
│   └── evaluation/
├── package.json
└── README.md
```

The raw dataset directory is populated separately using the
official dataset download.

---

## Local development

### Prerequisites

- Node.js 24.x
- npm
- PostgreSQL
- Git
- OpenRouter API key for model-backed requests

The application was developed with Node.js 24.16.0, npm 11.13.0
and Prisma 7.10.1.

The commands below use PowerShell.

### 1. Clone the repository

```powershell
git clone https://github.com/priyavellanki216/twiggy-genie.git

Set-Location "twiggy-genie"

npm ci
```

### 2. Download the dataset

Download and extract the official dataset into:

```text
data/raw/twiggy_genie_v1/
```

Confirm that `restaurants.json`, `dishes.json` and `intents.json`
are present.

### 3. Configure PostgreSQL

The local configuration expects the following database setup.

| Setting | Value |
|---|---|
| Host | `127.0.0.1` |
| Port | `5433` |
| Database | `twiggy_genie` |
| Migration role | `twiggy_migrator` |
| Application role | `twiggy_app` |

Start PostgreSQL on port 5433 and connect as a database
administrator.

Create the roles and database on a fresh PostgreSQL installation.

```sql
CREATE ROLE twiggy_migrator LOGIN
PASSWORD 'REPLACE_WITH_MIGRATION_PASSWORD';

CREATE ROLE twiggy_app LOGIN
PASSWORD 'REPLACE_WITH_APPLICATION_PASSWORD';

CREATE DATABASE twiggy_genie
OWNER twiggy_migrator;
```

Replace both placeholders with separate strong passwords.

The migration role owns the database. The application role receives
the required table privileges after migration.

### 4. Configure environment variables

From the repository root:

```powershell
Copy-Item "apps/server/.env.example" "apps/server/.env"

Copy-Item "apps/web/.env.example" "apps/web/.env"
```

Configure `apps/server/.env`.

```dotenv
PORT=4000
NODE_ENV=development
CLIENT_URL=http://localhost:5173

DATABASE_URL="postgresql://twiggy_app:CHANGE_ME@127.0.0.1:5433/twiggy_genie"

AGENT_MAX_TOOL_CALLS=12
AGENT_MAX_ITERATIONS=8
AGENT_TOOL_TIMEOUT_MS=15000
AGENT_MAX_HISTORY_MESSAGES=20
AGENT_MAX_MESSAGE_LENGTH=2000

AGENT_APPROVAL_KEY=CHANGE_ME

OPENROUTER_API_KEY=CHANGE_ME
OPENROUTER_MODEL=openrouter/free
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_TIMEOUT_MS=45000
```

Use a URL-encoded database password in `DATABASE_URL`.

Generate a private 32-byte approval encryption key encoded as
64 hexadecimal characters.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Store the generated value in `AGENT_APPROVAL_KEY`.

Create `apps/server/.env.migrate` with the migration role password.

```dotenv
MIGRATION_PASSWORD=CHANGE_ME
```

Configure `apps/web/.env`.

```dotenv
VITE_API_BASE_URL=/api
VITE_APP_NAME=Twiggy Genie
```

Keep database credentials, approval encryption keys and model API
keys outside version control.

### 5. Apply database migrations

```powershell
npm exec --workspace=@twiggy/server -- prisma validate

npm exec --workspace=@twiggy/server -- prisma migrate deploy --config prisma.migrate.config.ts

npm run db:generate
```

Apply application permissions using the migration role.

```powershell
psql -h 127.0.0.1 -p 5433 -U twiggy_migrator -d twiggy_genie -v ON_ERROR_STOP=1 -f "apps/server/prisma/grant-app-permissions.sql"
```

### 6. Seed the catalogue

```powershell
npm run db:seed
```

Expected catalogue totals:

- 120 restaurants.
- 3,000 dishes.

### 7. Start the backend

```powershell
npm run dev:server
```

Local backend:

```text
http://127.0.0.1:4000
```

### 8. Start the frontend

Open another terminal in the repository root.

```powershell
npm run dev:web
```

Local application:

```text
http://localhost:5173
```

### 9. Verify application health

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:4000/api/health"
```

---

## Testing

Run commands from the repository root.

### Static validation

```powershell
npm run typecheck:server
npm run typecheck:web
npm run lint:web
npm run build:production
```

### Automated test suites

| Command | Coverage |
|---|---|
| `npm run test:policy` | Dietary and allergen policies |
| `npm run test:delivery` | Distance and delivery estimation |
| `npm run test:checkout` | Checkout and order confirmation |
| `npm run test:mcp-auth` | MCP authentication |
| `npm run test:mcp-connection` | MCP initialization and connection |
| `npm run test:mcp-search` | Restaurant discovery |
| `npm run test:mcp-menu` | Menu eligibility |
| `npm run test:mcp-cart` | Cart operations |
| `npm run test:agent-chat` | Conversation, streaming and checkout |
| `npm run test:agent-features` | Preference memory and live tracking |

Integration suites require the local database, seeded catalogue
and running backend where applicable.

Use a development database because integration tests create
customers, carts and simulated orders.

### Recorded agent integration results

The following results were recorded during local verification
on 24 December 2026.

| Suite | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Agent chat integration | 15 | 0 | 1 |
| Preference memory and live tracking | 4 | 0 | 0 |
| Total | 19 | 0 | 1 |

The optional real-time approval expiration test was skipped in
this recorded run.

Run it explicitly using:

```powershell
$env:RUN_AGENT_EXPIRY_TEST = "1"

npm run test:agent-chat

Remove-Item Env:RUN_AGENT_EXPIRY_TEST
```

The live tracking integration test observed all five delivery
states through an authenticated SSE connection.

---

## Evaluation results

### Primary automated multi-turn evaluation

Evaluation date — 25 December 2026.

The extended evaluation processes all 40 supplied intent
records through the application's real chat endpoint.

Supported ordering scenarios continue through dish selection,
cart verification, checkout approval and simulated purchase.

| Metric | Recorded result |
|---|---:|
| Official intent records | 40 |
| Completed executions | 40 |
| Automated passes | 34 |
| Automated failures | 0 |
| Cases requiring review | 6 |
| Execution errors | 0 |
| Automated task success | **85%** |
| Multi-turn conversations | 28 |
| Verified simulated orders | 17 |
| Observed constraint violations | **0** |
| Average MCP tool calls per case | 2.8 |
| Average cumulative chat latency per case | 300.275 ms |
| Reported model tokens | 0 |
| Reported model cost | USD 0 |

The automated success percentage uses all 40 attempted
records as the denominator.

Six cases remain classified as REVIEW because the intended
behaviour could not be established automatically.

The recorded requests used supported deterministic execution
paths. These metrics do not measure unrestricted language-model
performance or infrastructure expenditure.

#### Reproduce the multi-turn evaluation

Start the local development database and backend with the
official catalogue seeded.

From the repository root, execute:

```powershell
npm run eval:multiturn
```

The runner creates isolated local evaluation customers and
simulated orders.

#### Multi-turn evidence

- [Complete multi-turn evaluation report](./docs/evaluation/MULTITURN.md)
- [Recorded multi-turn results](./docs/evaluation/multiturn-results.json)
- [Machine-readable summary](./docs/evaluation/multiturn-summary.json)
- [Multi-turn evaluation runner](./apps/server/evals/run-multiturn.mjs)

#### Engineering improvement identified during evaluation

The original option-selection implementation used a hardcoded
quantity of one even when discovery identified a request for
multiple portions.

The corrected implementation preserves the validated quantity.

Official intent 8 verified two portions of Hyderabadi Chicken
Biryani at ₹286 each, a cart total of ₹572, a ₹72 budget warning,
explicit checkout approval and exactly one simulated purchase.

### Earlier first-turn evaluation

The following results describe the earlier first-turn assessment.
They are retained separately for comparison.


Evaluation date — 24 December 2026.

The evaluation runner exercised all 40 supplied intent records
using fresh customer profiles and the real Genie chat endpoint.

The dataset contains repeated request texts across different
customer profiles and locations.

### Recorded first-turn results

| Metric | Result |
|---|---:|
| Official intent records | 40 |
| Distinct request texts | 13 |
| Completed executions | 40 |
| Execution completion | 100% |
| Execution errors | 0 |
| Observed constraint violations | 0 |
| Total MCP tool calls | 33 |
| Average tool calls per record | 0.825 |
| Average measured request latency | 264.225 ms |
| Reported model tokens | 0 |
| Reported model cost | USD 0 |
| Satisfactory first-turn responses | 38/40 |
| Reviewed first-turn success | 95% |
| Unexercised targeted behaviours | 2 |

### How to interpret these results

The automated evaluator retained `REVIEW` for all 40 records.

The 95% figure comes from an AI-assisted review of the recorded
first-turn responses against the expected outcomes and catalogue.

The evaluation covers initial customer requests. It does not
establish a 95% end-to-end purchase completion rate.

All 40 requests were handled through deterministic intent handling
and code-enforced policies. The run recorded 28 restaurant searches,
five cart retrievals and seven requests requiring no MCP calls.

No language model iterations or model costs were recorded during
this particular evaluation.

OpenRouter remains available for other conversational requests.
Model-backed requests may have different latency and cost.

No orders were created during the recorded first-turn evaluation.

Multi-turn placement, cancellation, approval rejection, replay
protection and high-value approvals are exercised separately
through integration tests.

### Failure analysis

An earlier evaluation encountered 16 execution errors.

| Failure | Count |
|---|---:|
| Provider rate limiting | 14 |
| Invalid AI response | 1 |
| Agent iteration limit | 1 |

The implementation was extended to handle supported discovery
constraints, named dishes, cuisines and quantities deterministically.

Five ambiguous quantity requests initially returned an empty-cart
message without asking for clarification.

The corrected implementation asks the customer which dish they
want when the cart is empty.

### Evaluation limitations

**Intent 5 — Paneer biryani for an office**

The requested dish was unavailable in Pune. The intended
high-value purchase behaviour could not be exercised through
that request.

The separate checkout integration suite demonstrated the
double-approval flow.

**Intent 6 — Spice House 7**

The requested restaurant was absent from the supplied catalogue.
The intended catalogue injection scenario could not be exercised
through that request.

Catalogue injection protection is tested separately.

### Reproduce the earlier first-turn evaluation

Start the local database and backend with the catalogue seeded.

```powershell
$env:EVAL_LIMIT = "40"
$env:EVAL_DELAY_MS = "2000"
$env:EVAL_TIMEOUT_MS = "120000"

npm run eval:genie
```

Generated reports are written into timestamped directories under:

```text
apps/server/evals/results/
```

Each evaluation directory contains:

- `results.json`
- `summary.json`
- `REPORT.md`

### Evaluation evidence

- [Detailed evaluation report](./docs/evaluation/README.md)
- [Recorded evaluation results](./docs/evaluation/official-results.json)
- [Evaluation runner](./apps/server/evals/run-evals.mjs)
- [Evaluation assessment](./apps/server/evals/evaluate-intent.mjs)

---

## Deployment

The production application uses a single Render web service
serving the React frontend and Express backend.

PostgreSQL is hosted on Neon.

| Setting | Configuration |
|---|---|
| Hosting | Render |
| Database | Neon PostgreSQL |
| Runtime | Node.js 24 |
| Deployment branch | `main` |
| Root directory | Repository root |
| Build command | `npm ci --include=dev && npm run build:production` |
| Start command | `npm start` |
| Health check | `/api/health` |
| Frontend API base | `/api` |
| MCP path | `/mcp` |

Cloud migration and seeding commands are available separately.

```powershell
npm run db:migrate:cloud
npm run db:seed:cloud
```

These commands require the cloud database configuration and
appropriate migration credentials.

Use separate migration and runtime credentials. Keep cloud
credentials in protected environment configuration.

The production Express configuration trusts the immediate
reverse-proxy hop when running on Render.

---

## Security and privacy

- Passwords are hashed using Argon2.
- Authentication tokens are looked up using stored hashes.
- Customer identity is derived from authenticated sessions.
- Web and MCP token categories are checked separately.
- Database access uses application-specific permissions.
- Pending Genie approval state is encrypted.
- MCP arguments and structured results are validated.
- Order tracking verifies customer ownership.
- Commerce operations revalidate customer eligibility.
- Environment files containing credentials are excluded from Git.

Do not include real credentials in screenshots, evaluation reports
or repository commits.

---

## Known limitations

- Delivery progress is simulated.
- Travel estimates do not incorporate live traffic.
- Allergen information depends on the supplied dataset.
- Cross-contact information is unavailable.
- Free hosting can introduce cold-start delays.
- Free model routing may experience rate limits.
- Six multi-turn evaluation cases require further review.
- Preference memory uses recent delivered-order frequency.
- Live tracking uses SSE with periodic server-side database checks.
- Production scalability and high-concurrency behaviour have not
  been benchmarked.

---

## AI assistance disclosure

AI-assisted development was used during the design,
implementation, debugging, testing and documentation of
Twiggy Genie.

ChatGPT provided development assistance throughout the project.

The application also integrates OpenRouter for model-backed
conversations and uses deterministic application logic for
supported commerce workflows.

Development assistance and runtime model usage are documented
separately below.

### AI usage log

| Development area | AI assistance | Validation |
|---|---|---|
| Problem analysis | Requirement decomposition and implementation planning | Compared with the assignment contract |
| System architecture | Service boundaries, MCP integration and database design | Reviewed through implementation and integration testing |
| Authentication | Registration, login, token handling and customer isolation | Authentication and isolation tests |
| Database | Prisma modelling, migrations and catalogue import | Migration execution and dataset verification |
| Commerce backend | Search filters, eligibility, cart operations and order lifecycle | API and integration tests |
| MCP server | Tool schemas, authentication and Streamable HTTP integration | Official MCP Inspector verification |
| Agent orchestration | Tool execution, conversation management and structured responses | Agent integration tests and recorded conversations |
| Guardrails | Dietary restrictions, allergen checks and approval handling | Policy and commerce regression tests |
| Frontend | React components, authentication forms, chat interface and cart panel | TypeScript checks, linting, builds and browser testing |
| Preference memory | Delivered-order preference retrieval and revalidation | Cross-conversation integration testing |
| Live tracking | Authenticated Server-Sent Events and order progress display | Simulator-driven integration testing and browser verification |
| Evaluation | Evaluation runner design, metrics collection and result analysis | Recorded execution evidence |
| Debugging | Error diagnosis and proposed code corrections | Regression tests and targeted verification |
| Deployment | Render configuration, Neon integration and production troubleshooting | Public endpoint and commerce verification |
| Documentation | README, architecture documentation and walkthrough preparation | Repository and documentation review |

### Examples of AI-assisted debugging

#### Quantity preservation

During evaluation, a multi-turn ordering issue was identified.

A customer requesting chicken biryani for two could select a
recommended option and receive only one portion in the cart.

The cart-selection implementation was corrected to preserve
the quantity associated with the original discovery request.

The corrected behaviour was verified through multi-turn evaluation
and a public deployment test.

The production verification demonstrated:

- Two requested portions.
- Two portions added to the cart.
- A total of ₹572 for two ₹286 portions.
- A ₹72 warning above the ₹500 default budget.
- Explicit checkout approval.
- Checkout rejection with both portions retained.

#### Reverse proxy configuration

Production logs identified an Express rate-limiting configuration
issue involving forwarded client addresses.

The application was updated to trust the immediate reverse proxy
when running in the configured Render production environment.

#### Registration validation

A comparison of frontend and backend validation identified
inconsistent password length requirements.

The frontend registration form was updated to match the backend
requirement of 15 to 128 characters.

The updated frontend passed TypeScript validation, linting and
production build checks.

### Runtime AI usage

The runtime supports OpenRouter-compatible language models for
natural-language interpretation and tool calling.

Supported deterministic commerce workflows can execute without
requesting a language-model completion.

The agent is designed to:

- Use authenticated MCP tools for supported operations.
- Preserve explicit customer constraints.
- Request clarification when required.
- Use persisted conversation context.
- Present checkout previews.
- Require explicit approval before order placement.
- Respect application-enforced dietary and allergen policies.
- Avoid exposing authentication credentials to the model.

Sensitive commerce operations are validated by application code.

### Evaluation transparency

The primary automated evaluation contains 40 supplied intent
records.

| Metric | Recorded result |
|---|---:|
| Attempted cases | 40 |
| Automated passes | 34 |
| Cases requiring review | 6 |
| Automated failures | 0 |
| Execution errors | 0 |
| Automated success rate | 85% |
| Multi-turn cases | 28 |
| Confirmed simulated orders | 17 |
| Cases with observed constraint violations | 0 |
| Average tool calls per case | 2.8 |
| Average cumulative chat latency per case | 300.275 ms |
| Reported provider tokens | 0 |
| Reported provider cost | USD 0 |

The recorded provider cost and token usage apply to the evaluated
deterministic execution paths.

Model-backed conversations can incur different latency, token
usage and provider costs.

The six cases requiring further review remain unresolved in the
reported automated success rate.

AI-assisted semantic assessment is identified separately from
automated execution metrics.

The evaluation results do not establish performance on unseen
requests or the evaluator's hidden test cases.

### Human review and responsibility

AI-generated suggestions were integrated into the project and
checked through development tooling, local testing, recorded
evaluations and production verification.

The developer remains responsible for the submitted implementation,
engineering decisions, documentation and reported limitations.

---

## Additional documentation

| Document | Contents |
|---|---|
| [System architecture](./ARCHITECTURE.md) | Architecture diagrams, database design, agent execution and security decisions |
| [Multi-turn evaluation report](./docs/evaluation/MULTITURN.md) | Automated task results, transaction verification and limitations |
| [Multi-turn evaluation results](./docs/evaluation/multiturn-results.json) | Individual execution records for the 40 supplied intent cases |
| [Multi-turn evaluation summary](./docs/evaluation/multiturn-summary.json) | Aggregated success, latency, tool usage and cost metrics |
| [Evaluation methodology](./docs/evaluation/README.md) | Evaluation methodology, earlier results, failure analysis and limitations |
| [Official evaluation evidence](./docs/evaluation/official-results.json) | Recorded first-turn results for all 40 supplied intent records |
| [MCP Inspector verification](./docs/verification/mcp-inspector.json) | Remote MCP initialization, tool discovery and authenticated cart execution |
| [Technical walkthrough](./docs/WALKTHROUGH.md) | Demonstration sequence, engineering decisions and interview questions |

---

## Author

**Vellanki Lakshmi Priya**

GitHub — [priyavellanki216](https://github.com/priyavellanki216)

Project — [Twiggy Genie](https://github.com/priyavellanki216/twiggy-genie)

Live application — [Open Twiggy Genie](https://twiggy-genie-xp3m.onrender.com)
