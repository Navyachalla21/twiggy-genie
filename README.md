# Twiggy Genie
Food ordering over MCP, plus a chat agent that uses the same MCP tools.

Live: https://twiggy-genie-7y5t.onrender.com · MCP: `/mcp` (Streamable HTTP, bearer token)

## Setup
`npm install`, then `npm start` (port 3000).

Set the variables in `.env.example` in your shell or host:

    DATABASE_URL=
    GEMINI_API_KEY=
    GEMINI_MODEL=gemini-3.5-flash-lite

## Test login / token
Web login (test account, no real data): `demo@example.com` / `TwiggyDemo123`

    POST /api/eval/token
    {"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
Use the returned token as `Authorization: Bearer <token>`.

## Feature status
| Item | Status |
|---|---|
| MCP server, 8 tools, typed schemas, confirmation id | Done |
| Diet, allergen, budget and over ₹2,000 checks in code | Done |
| Genie chat, visible tool calls, live cart | Done |
| Eval script (`eval.ts`) | Done, results below |
| Sign up, log in, profile with address | Done |
| Postgres (users, tokens, orders) | Done |
| REST Commerce API (`api.ts`) | Done |
| Automated tests, streaming | Not done |

## Evals
    BASE_URL=https://twiggy-genie-7y5t.onrender.com npx tsx eval.ts
Success checks are approximate: order placed after "yes", or a question asked, or no order when refusal is expected.

| Run | Success | Violations | Errors | Avg tools | Avg latency | Est. cost |
|---|---|---|---|---|---|---|
| 1 (single message, then "yes") | 17/25 | 0 | 1 | 3.64 | 9.4 s | $0.0622 |
| 2 (follow-up added, 15 s pauses) | 17/25 | 0 | 6 (rate limit) | 3.76 | 10.4 s | $0.0782 |
| 3 (follow-up added, 40 s pauses) | 22/25 | 0 | 1 (model busy) | 4.12 | 12.3 s | $0.0861 |

Run 3 failures: intent 2 found nothing suitable open; intent 5 stopped on the spending limit; intent 14 hit a busy model.
Cost is estimated at paid flash-lite rates; the runs used the free tier.

Model: gemini-3.5-flash-lite. Run at night (IST), when some restaurants are closed.

Failure studied: intent 20 ("a dessert under 150") searched repeatedly and hit the tool limit. Change: the prompt now caps searches at 3 per message.
The eval was also changed for run 2 to answer one follow-up question, so runs 1 and 2 are not directly comparable.

## AI usage log
The code and documents were largely generated with Claude (26 Dec). I set up, deployed and manually tested ordering through MCP Inspector and the chat.
