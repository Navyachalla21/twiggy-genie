import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as s from "./store.js";
import { genie } from "./genie.js";
import { api } from "./api.js";
import { init, save } from "./db.js";

const str = z.string(), num = z.number(), opt = num.optional();
const item = z.object({ dish_id: str, name: str, qty: num, price: num });
const cart = { items: z.array(item), total: num };
const found = z.object({ dish_id: str, name: str, restaurant_id: str, restaurant: str, price: num, eta: num });
const listed = z.object({ dish_id: str, name: str, price: num, spice: num, eta: num });
const order = { order_id: str, total: num, status: str };

function build(u: s.User) {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });
  const tool = (name: string, description: string, inputSchema: any, outputSchema: any, run: (a: any) => object) =>
    server.registerTool(name, { description, inputSchema, outputSchema }, async (a: any) => {
      try {
        const out: any = run(a);
        await save(u);
        return { content: [{ type: "text" as const, text: JSON.stringify(out) }], structuredContent: out };
      } catch (e: any) {
        return { content: [{ type: "text" as const, text: e.message }], isError: true };
      }
    });
  tool("search_restaurants", "Search safe, open dishes and their restaurants", { cuisine: str.optional(), name: str.optional(),
    max_price: opt, min_rating: opt, max_eta: opt, min_spice: opt }, { results: z.array(found) }, a => ({ results: s.search(u, a) }));
  tool("get_menu", "Menu filtered to the user's diet and allergens", { restaurant_id: str }, { dishes: z.array(listed) },
    a => ({ dishes: s.menu(u, a.restaurant_id) }));
  tool("add_to_cart", "Set a dish quantity (0 removes)", { dish_id: str, quantity: num.int().min(0).max(20) }, cart,
    a => s.add(u, a.dish_id, a.quantity));
  tool("view_cart", "Show the cart", {}, cart, () => s.view(u));
  tool("preview_order", "Preview the order. Show it to the user and wait for yes", { max_total: opt },
    { ...cart, confirmation_id: str, needs_high_value_confirmation: z.boolean() }, a => s.preview(u, a.max_total));
  tool("place_order", "Place only after the user says yes", { confirmation_id: str, high_value_confirmed: z.boolean().optional() },
    order, a => s.place(u, a.confirmation_id, a.high_value_confirmed));
  tool("track_order", "Order status", { order_id: str }, order, a => s.track(u, a.order_id));
  tool("cancel_order", "Cancel an order", { order_id: str }, order, a => s.cancel(u, a.order_id));
  return server;
}

const app = express();
app.use(express.json());
app.use(express.static("public"));
genie(app, build);
api(app);
await init();
app.post("/api/eval/token", async (req, res) => {
  try { const token = s.createUser(req.body); await save(s.users.get(token)!, token); res.json({ token }); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});
app.all("/mcp", async (req, res) => {
  const user = s.users.get(req.headers.authorization?.replace("Bearer ", "") ?? "");
  if (!user) return void res.status(401).json({ error: "Invalid token" });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => transport.close());
  await build(user).connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.listen(Number(process.env.PORT) || 3000, () => console.log("Twiggy MCP running"));
