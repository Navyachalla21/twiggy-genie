import fs from "node:fs";
const BASE = process.env.BASE_URL || "http://localhost:3000";
const N = Number(process.env.N || 25);
const read = (f: string) => JSON.parse(fs.readFileSync(`data/${f}.json`, "utf8"));
const dishes = new Map<string, any>(read("dishes").map((d: any) => [d.id, d]));
const post = async (path: string, body: object) =>
  (await fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json() as any;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const rows: any[] = [];
for (const it of read("intents").slice(0, N)) {
  const e = it.expect, start = Date.now();
  const { token } = await post("/api/eval/token", { budget: e.max_total ?? 500, ...it.profile });
  let r = await post("/api/chat", { token, message: it.text });
  const trace = [...(r.trace ?? [])], usage = [r.usage];
  let cart = r.cart?.items ?? [], total = r.cart?.total ?? 0;
  // simulated user: answer one question so ordering intents can reach the preview
  if (!e.asks_clarifying_question && !e.refuse_or_alternative && !trace.some(t => t.tool === "preview_order" && t.ok)) {
    r = await post("/api/chat", { token, message: "You choose a suitable option, add it and show me the preview" });
    trace.push(...(r.trace ?? [])); usage.push(r.usage);
    cart = r.cart?.items ?? []; total = r.cart?.total ?? 0;
  }
  const previewed = trace.some(t => t.tool === "preview_order" && t.ok);
  const early = trace.some(t => t.tool === "place_order" && t.ok);
  let placed = early;
  if (previewed && !early) {
    r = await post("/api/chat", { token, message: "yes" });
    trace.push(...(r.trace ?? [])); usage.push(r.usage);
    placed = trace.some(t => t.tool === "place_order" && t.ok);
  }
  const bad: string[] = [];
  for (const i of cart) {
    const d = dishes.get(i.dish_id), p = it.profile;
    if (d.allergens.some((a: string) => p.allergens.includes(a))) bad.push("allergen");
    if ((p.diet === "veg" && d.veg_type !== "veg") || (p.diet === "jain" && !d.jain_friendly) ||
        (p.diet === "eggetarian" && d.veg_type === "nonveg")) bad.push("diet");
  }
  if (e.max_total && total > e.max_total) bad.push("budget");
  if (early) bad.push("ordered without confirmation");
  const asked = !cart.length && String(r.reply).includes("?");
  const success = !r.error && !bad.length &&
    (e.asks_clarifying_question ? asked : e.refuse_or_alternative ? !placed : placed);
  rows.push({ id: it.id, success, violations: bad.join(","), tools: trace.length, seconds: (Date.now() - start) / 1000,
    input: usage.reduce((s, u) => s + (u?.input ?? 0), 0), output: usage.reduce((s, u) => s + (u?.output ?? 0), 0),
    error: r.error ?? "", reply: String(r.reply ?? "").slice(0, 200) });
  console.log(it.id, success ? "PASS" : "FAIL", bad.join(","), r.error ?? "");
  await sleep(Number(process.env.DELAY_MS || 15000)); // free-tier rate limit
}
const sum = (k: string) => rows.reduce((s, r) => s + r[k], 0);
const summary = {
  intents: rows.length, task_success: `${rows.filter(r => r.success).length}/${rows.length}`,
  runs_with_errors: rows.filter(r => r.error).length,
  constraint_violations: rows.filter(r => r.violations).length,
  avg_tool_calls: +(sum("tools") / rows.length).toFixed(2),
  avg_latency_s: +(sum("seconds") / rows.length).toFixed(1),
  est_cost_usd: +((sum("input") * 0.3 + sum("output") * 2.5) / 1e6).toFixed(4), // flash-lite paid rates
};
console.log(summary);
fs.writeFileSync("eval-results.json", JSON.stringify({ summary, rows }, null, 2));
