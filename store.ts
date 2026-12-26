import fs from "node:fs";
import { randomUUID, createHash } from "node:crypto";
const load = (f: string) => JSON.parse(fs.readFileSync(new URL(`./data/${f}.json`, import.meta.url), "utf8"));
export const restaurants: any[] = load("restaurants");
export const dishes: any[] = load("dishes");
const CITY: Record<string, [number, number]> = { Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209], Hyderabad: [17.385, 78.4867], Chennai: [13.0827, 80.2707], Pune: [18.5204, 73.8567] };
export type User = { id: string; email?: string; pass?: string; address?: string; diet: string; allergens: string[]; city: string; budget: number;
  cart: Map<string, number>; preview?: { id: string; hash: string; expires: number } };
export const sha = (t: string) => createHash("sha256").update(t).digest("hex");
class Tokens extends Map<string, User> { get(t: string) { return super.get(sha(t)); } } // keys are token hashes
export const users = new Tokens();
export function newToken(u: User) { const t = randomUUID(); users.set(sha(t), u); return t; }
export const orders: { id: string; user: User; total: number; at: number; cancelled?: boolean }[] = [];

export function createUser(p: any) {
  if (!["veg", "jain", "eggetarian", "nonveg"].includes(p?.diet) || !CITY[p.city] || !Array.isArray(p.allergens))
    throw new Error("Invalid profile");
  return newToken({ id: randomUUID(), diet: p.diet, city: p.city, budget: Number(p.budget) || 500,
    allergens: p.allergens.map((a: string) => a.toLowerCase()), cart: new Map() });
}
const rest = (id: string) => restaurants.find(r => r.id === id);
const dish = (id: string) => dishes.find(d => d.id === id);
function isOpen(r: any) {
  const now = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(11, 16); // IST
  const [a, b] = r.open_hours.split("-");
  return r.is_open && (a <= b ? now >= a && now <= b : now >= a || now <= b);
}
function eta(u: User, r: any, prep: number) { // assumes city centre, 3 min per km
  const [lat, lng] = CITY[u.city];
  return Math.round(prep + 3 * Math.hypot((r.lat - lat) * 111, (r.lng - lng) * 108));
}
function unsafe(u: User, d: any): string | null {
  const hit = d.allergens.find((a: string) => u.allergens.includes(a));
  if (hit) return `contains ${hit}`;
  if (u.diet === "veg" && d.veg_type !== "veg") return "not vegetarian";
  if (u.diet === "jain" && (d.veg_type !== "veg" || !d.jain_friendly)) return "not Jain";
  if (u.diet === "eggetarian" && d.veg_type === "nonveg") return "non-vegetarian";
  return null;
}
// restaurant descriptions are never returned, so injected text cannot reach the model
export function search(u: User, q: any) {
  return dishes.flatMap(d => {
    const r = rest(d.restaurant_id), mins = eta(u, r, d.prep_minutes);
    const ok = r.city === u.city && isOpen(r) && !unsafe(u, d)
      && (!q.cuisine || r.cuisine.toLowerCase() === q.cuisine.toLowerCase())
      && (!q.name || d.name.toLowerCase().includes(q.name.toLowerCase()))
      && (!q.max_price || d.price <= q.max_price) && (!q.min_rating || r.rating >= q.min_rating)
      && (!q.max_eta || mins <= q.max_eta) && (!q.min_spice || d.spice_level >= q.min_spice);
    return ok ? [{ dish_id: d.id, name: d.name, restaurant_id: r.id, restaurant: r.name, price: d.price, eta: mins }] : [];
  }).slice(0, 20);
}
export function menu(u: User, id: string) {
  const r = rest(id);
  if (!r || r.city !== u.city) throw new Error("Restaurant not found in your city");
  return dishes.filter(d => d.restaurant_id === id && !unsafe(u, d))
    .map(d => ({ dish_id: d.id, name: d.name, price: d.price, spice: d.spice_level, eta: eta(u, r, d.prep_minutes) }));
}
function check(u: User, d: any) {
  if (!d) throw new Error("Unknown dish");
  const r = rest(d.restaurant_id), why = unsafe(u, d);
  if (why) throw new Error(`Blocked: ${d.name} ${why}`);
  if (r.city !== u.city) throw new Error("Restaurant is in another city");
  if (!isOpen(r)) throw new Error("Restaurant is closed");
}
export function view(u: User) {
  const items = [...u.cart].map(([id, qty]) => ({ dish_id: id, name: dish(id).name, qty, price: dish(id).price }));
  return { items, total: items.reduce((s, i) => s + i.qty * i.price, 0) };
}
export function add(u: User, id: string, qty: number) { // qty sets the quantity; 0 removes
  if (qty === 0) u.cart.delete(id);
  else {
    check(u, dish(id));
    const first = u.cart.keys().next().value;
    if (first && dish(first).restaurant_id !== dish(id).restaurant_id) throw new Error("Cart has another restaurant; remove it first");
    u.cart.set(id, qty);
  }
  u.preview = undefined;
  return view(u);
}
const hash = (u: User) => createHash("sha256").update(JSON.stringify(view(u))).digest("hex");
export function preview(u: User, maxTotal?: number) {
  const cart = view(u), limit = maxTotal ?? u.budget;
  if (!cart.items.length) throw new Error("Cart is empty");
  u.cart.forEach((_, id) => check(u, dish(id)));
  if (cart.total > limit) throw new Error(`Total ₹${cart.total} is over the ₹${limit} limit; ask the user`);
  u.preview = { id: randomUUID(), hash: hash(u), expires: Date.now() + 600e3 };
  return { ...cart, confirmation_id: u.preview.id, needs_high_value_confirmation: cart.total > 2000 };
}
export function place(u: User, id: string, highValueOk?: boolean) {
  const p = u.preview;
  if (!p || p.id !== id || Date.now() > p.expires || p.hash !== hash(u)) throw new Error("Invalid or expired confirmation id");
  u.cart.forEach((_, d) => check(u, dish(d)));
  const { total } = view(u);
  if (total > 2000 && !highValueOk) throw new Error("Over ₹2,000: ask the user again, then set high_value_confirmed");
  const o = { id: randomUUID(), user: u, total, at: Date.now() };
  orders.push(o); u.cart.clear(); u.preview = undefined;
  return track(u, o.id);
}
const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const own = (u: User, id: string) => { const o = orders.find(o => o.id === id && o.user === u); if (!o) throw new Error("Order not found"); return o; };
export function track(u: User, id: string) { // simulator: one step per minute
  const o = own(u, id);
  return { order_id: o.id, total: o.total, status: o.cancelled ? "CANCELLED" : STEPS[Math.min(4, Math.floor((Date.now() - o.at) / 60e3))] };
}
export function cancel(u: User, id: string) {
  if (!["PLACED", "ACCEPTED"].includes(track(u, id).status)) throw new Error("Too late to cancel");
  own(u, id).cancelled = true;
  return track(u, id);
}
