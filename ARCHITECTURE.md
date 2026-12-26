# Architecture
```mermaid
flowchart LR
  Browser --> Genie[/api/chat/]
  Genie --> Gemini
  Genie -- in-memory MCP --> MCP[MCP tools]
  Client[MCP client] -- HTTP + bearer --> MCP
  MCP --> Store[store.ts rules] --> Data[(JSON data)]
```
## Data model
- User: token, diet, allergens, city, budget, cart, preview {id, cart hash, expiry}
- Order: id, user, total, created time, cancelled
- Restaurants and dishes: loaded from the dataset

## Safety
- Rules run in `store.ts`, so they apply to every client.
- `place_order` needs an unexpired confirmation id matching the current cart.
- Genie also requires "yes" in a message sent after the preview.
- Restaurant descriptions are never sent to the model.

## Trade-offs
- Data is cached in memory and written through to Postgres: simple, but supports only one server instance.
- Passwords are salted scrypt hashes; only token hashes are stored. Tokens do not expire yet.
- ETA assumes the user is at the city centre, 3 minutes per km.
- Order status advances once a minute (simulator).
- The yes-check matches the first word only, so "yes but..." counts as yes.
