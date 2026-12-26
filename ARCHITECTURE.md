# Architecture

## Overview
```mermaid
flowchart LR
  Browser --> Genie["Genie agent: /api/chat"]
  Genie --> Gemini
  Genie -- "in-memory MCP" --> MCP["MCP tools: server.ts"]
  Client["MCP client"] -- "HTTP + bearer" --> MCP
  Rest["REST client"] --> API["Commerce API: api.ts"]
  MCP --> Store["Business rules: store.ts"]
  API --> Store
  Store --> Data[("Dataset JSON")]
  Store -- "db.ts" --> DB[("Postgres")]
```

| File | Responsibility |
|---|---|
| `server.ts` | HTTP server and MCP tools |
| `store.ts` | Search, cart, orders and safety rules |
| `api.ts` | Sign up, login and Commerce API |
| `db.ts` | Loads and saves users, tokens and orders |
| `genie.ts` | Agent loop and confirmation gate |

## Order flow
1. `add_to_cart` checks diet, allergens, city and opening hours. A cart holds one restaurant.
2. `preview_order` checks the budget and returns a confirmation id, valid for 10 minutes and tied to the cart contents.
3. The user says yes.
4. `place_order` verifies the id, rechecks safety and hours, then creates the order.
5. The simulator advances the status each minute: PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED.

## Data model
| Entity | Fields |
|---|---|
| users | id, email, password hash, profile, cart and preview (JSON) |
| tokens | token hash, user id |
| orders | id, user id, total, created time, cancelled |

Restaurants and dishes are read from the dataset at startup.

## Safety
- Rules live in `store.ts`, so MCP, REST and chat share them. A model can be wrong or manipulated; the server check still applies.
- Genie also blocks `place_order` unless the user’s message after the preview starts with a yes word.
- Restaurant descriptions, which contain injected instructions, are never returned to the model.

## Trade-offs
- **In-memory cache with write-through to Postgres:** simple and fast, but limited to one instance.
- **ETA:** preparation time plus 3 minutes per km from the city centre.
- **Confirmation words:** only the first word is checked, so “yes, but…” counts as yes.
- **Security:** passwords use salted scrypt and only token hashes are stored.
