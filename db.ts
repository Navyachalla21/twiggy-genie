import pg from "pg";
import * as s from "./store.js";
const db = process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL }) : null;
db?.on("error", e => console.error("Database:", e.message)); // idle connections may drop

export async function init() {
  if (!db) return console.log("No DATABASE_URL: data is kept in memory only");
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (id uuid PRIMARY KEY, email text UNIQUE, password_hash text, data jsonb NOT NULL);
    CREATE TABLE IF NOT EXISTS tokens (hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS orders (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id),
      total int NOT NULL, created_at bigint NOT NULL, cancelled boolean NOT NULL DEFAULT false)`);
  const byId = new Map<string, s.User>();
  for (const r of (await db.query("SELECT * FROM users")).rows)
    byId.set(r.id, { ...r.data, id: r.id, email: r.email ?? undefined, pass: r.password_hash ?? undefined, cart: new Map(r.data.cart) });
  for (const r of (await db.query("SELECT * FROM tokens")).rows) s.users.set(r.hash, byId.get(r.user_id)!);
  for (const r of (await db.query("SELECT * FROM orders")).rows)
    s.orders.push({ id: r.id, user: byId.get(r.user_id)!, total: r.total, at: Number(r.created_at), cancelled: r.cancelled });
  console.log(`Database connected: ${byId.size} users, ${s.orders.length} orders`);
}
export async function save(u: s.User, token?: string) {
  if (!db) return;
  const { id, email, pass, cart, ...rest } = u;
  await db.query(`INSERT INTO users VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO UPDATE SET data = $4`,
    [id, email ?? null, pass ?? null, JSON.stringify({ ...rest, cart: [...cart] })]);
  if (token) await db.query("INSERT INTO tokens VALUES ($1,$2)", [s.sha(token), id]);
  for (const o of s.orders.filter(o => o.user === u))
    await db.query(`INSERT INTO orders VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO UPDATE SET cancelled = $5`,
      [o.id, id, o.total, o.at, !!o.cancelled]);
}
