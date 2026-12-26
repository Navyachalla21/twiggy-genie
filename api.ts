import type { Express, Request } from "express";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import * as s from "./store.js";
import { save } from "./db.js";

const hashPassword = (pw: string, salt = randomBytes(16).toString("hex")) => `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
const matches = (pw: string, stored: string) => timingSafeEqual(Buffer.from(hashPassword(pw, stored.split(":")[0])), Buffer.from(stored));
const findByEmail = (email: string) => [...s.users.values()].find(u => u.email === email);
const num = (v: any) => (v ? Number(v) : undefined);

export function api(app: Express) {
  app.post("/api/signup", async (req, res) => {
    try {
      const email = String(req.body.email ?? "").trim().toLowerCase(), pw = String(req.body.password ?? "");
      if (!email.includes("@") || pw.length < 8 || !req.body.address) throw new Error("Enter an email, a password of 8+ characters and an address");
      if (findByEmail(email)) throw new Error("Email already registered; log in");
      const token = s.createUser(req.body), u = s.users.get(token)!;
      Object.assign(u, { email, pass: hashPassword(pw), address: String(req.body.address) });
      await save(u, token);
      res.json({ token });
    } catch (e: any) { res.status(400).json({ error: e.message }); }
  });
  app.post("/api/login", async (req, res) => {
    const u = findByEmail(String(req.body.email ?? "").trim().toLowerCase());
    if (!u?.pass || !matches(String(req.body.password ?? ""), u.pass)) return void res.status(401).json({ error: "Wrong email or password" });
    const token = s.newToken(u);
    await save(u, token);
    res.json({ token });
  });

  // Commerce API, all per user (Authorization: Bearer <token>)
  const route = (method: "get" | "post", path: string, run: (u: s.User, req: Request) => unknown) =>
    app[method](path, async (req, res) => {
      const u = s.users.get(req.headers.authorization?.replace("Bearer ", "") ?? "");
      if (!u) return void res.status(401).json({ error: "Invalid token" });
      try { const out = run(u, req); await save(u); res.json(out); }
      catch (e: any) { res.status(400).json({ error: e.message }); }
    });
  route("get", "/api/profile", u => ({ email: u.email, address: u.address, diet: u.diet, allergens: u.allergens, city: u.city, budget: u.budget }));
  route("get", "/api/restaurants", (u, { query: q }) => s.search(u, { cuisine: q.cuisine, name: q.name,
    max_price: num(q.max_price), min_rating: num(q.min_rating), max_eta: num(q.max_eta), min_spice: num(q.min_spice) }));
  route("get", "/api/restaurants/:id/menu", (u, req) => s.menu(u, req.params.id));
  route("get", "/api/cart", u => s.view(u));
  route("post", "/api/cart", (u, req) => s.add(u, req.body.dish_id, Math.min(20, Math.max(0, Math.floor(Number(req.body.quantity) || 0)))));
  route("post", "/api/orders/preview", (u, req) => s.preview(u, num(req.body.max_total)));
  route("post", "/api/orders", (u, req) => s.place(u, req.body.confirmation_id, req.body.high_value_confirmed === true));
  route("get", "/api/orders/:id", (u, req) => s.track(u, req.params.id));
  route("post", "/api/orders/:id/cancel", (u, req) => s.cancel(u, req.params.id));
}
