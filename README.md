# Twiggy Genie

Order food from any MCP-capable AI assistant, or from Twiggy’s own chat agent, with diet, allergen and budget rules enforced in server code.

**Live app:** https://twiggy-genie-7y5t.onrender.com
**MCP endpoint:** `https://twiggy-genie-7y5t.onrender.com/mcp` (Streamable HTTP, bearer token)

> Restaurants accept orders only during their opening hours (IST), so late-night searches can return nothing. The free hosting tier may take about a minute to wake up.

## Features
- **MCP server** with 8 typed tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- **Genie chat agent** that uses the same tools, with a visible tool trace and live cart
- **Commerce REST API** for search, menus, cart and order lifecycle
- **Accounts** with sign up, login and a food profile, stored in Postgres
- **Guardrails in code:** allergen and diet filtering, budget check at preview, confirmation id required to order, extra confirmation above ₹2,000

## Tech stack
TypeScript, Express, official MCP SDK, Gemini (`gemini-3.5-flash-lite`), Postgres (Neon), Render.

## Getting started
```bash
npm install
npm start      # http://localhost:3000
```
Set the variables listed in `.env.example` in your shell or host. The app does not load `.env` files itself. Without `DATABASE_URL`, data is kept in memory.

## Test access
**Web login** (test account only): `demo@example.com` / `TwiggyDemo123`

**MCP token:**
```http
POST /api/eval/token
Content-Type: application/json

{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
```
Send the returned token as `Authorization: Bearer <token>`.

## Commerce API
All routes except sign up and login need the bearer token.

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/signup`, `/api/login` | Create an account or log in |
| GET | `/api/profile` | Current profile |
| GET | `/api/restaurants` | Search dishes and restaurants |
| GET | `/api/restaurants/:id/menu` | Safe menu for the user |
| GET, POST | `/api/cart` | View or update the cart |
| POST | `/api/orders/preview` | Preview and get a confirmation id |
| POST | `/api/orders` | Place the order |
| GET | `/api/orders/:id` | Track |
| POST | `/api/orders/:id/cancel` | Cancel |

## Evaluation
```bash
BASE_URL=https://twiggy-genie-7y5t.onrender.com npx tsx eval.ts
```
Runs 25 sample intents. Success checks are approximate.

| Run | Setup | Success | Violations | Errors | Avg tools | Avg latency | Est. cost |
|---|---|---|---|---|---|---|---|
| 1 | Single message, then “yes” | 17/25 | 0 | 1 | 3.64 | 9.4 s | $0.0622 |
| 2 | One follow-up added, 15 s pauses | 17/25 | 0 | 6 (rate limit) | 3.76 | 10.4 s | $0.0782 |
| 3 | One follow-up added, 40 s pauses | 22/25 | 0 | 1 (model busy) | 4.12 | 12.3 s | $0.0861 |

Cost is estimated at paid flash-lite rates; the runs used the free tier.

**What changed:** in run 1, intent 20 (“a dessert under 150”) searched repeatedly until it hit the tool limit. The prompt now caps searches at 3 per message. The evaluator was also changed to answer one follow-up question, so run 1 is not directly comparable with later runs.

**Run 3 failures:** intent 2 found nothing suitable open, intent 5 stopped at the spending limit, and intent 14 hit a busy model.

## Limitations and next steps
- No automated tests or streaming replies yet
- ETA assumes the user is at the city centre
- Tokens do not expire and there is no rate limiting
- A single server instance only

## AI usage log
The code and documents were largely generated with Claude (26 December 2026). I set up, deployed and manually tested the application.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design.
