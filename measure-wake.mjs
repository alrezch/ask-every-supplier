// How long does a new line wait before a worker takes it? node measure-wake.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import { connect, createTables, startDatabase } from "./db.mjs";
import { ask } from "./queue.mjs";
import { startSuppliers } from "./suppliers.mjs";
const dir = `${import.meta.dirname}/.data-wake`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(dir, { recursive: true, force: true });
const base = await startDatabase({ port: 54351, dir }), db = connect(base.url); await createTables(db);
const shops = await startSuppliers({ port: 54352, apiDelay: 5, pageDelay: 5 });
for (const [name, args, idle, n] of [["the bell", ["--listen"], "60", 12], ["the round, every 2 s", [], "2", 10]]) {
  await db.query("truncate jobs, orders restart identity");
  const w = spawn(process.execPath, ["worker.mjs", ...args], { cwd: import.meta.dirname, stdio: "ignore", env: { ...process.env, DATABASE_URL: base.url, SUPPLIERS_URL: shops.url, IDLE_SECONDS: idle } });
  await sleep(1500);
  for (let i = 0; i < n; i++) { await ask(db, { camera: "Halmar HX-35 II", part: "Shutter curtain" }); await sleep(400 + Math.random() * 2000); }
  const { rows } = await db.query("select extract(epoch from taken_at - created_at) * 1000 ms from jobs where taken_at is not null order by 1"), ms = rows.map((r) => Number(r.ms));
  console.log(`${name}: ${ms.length} lines, middle ${ms[ms.length >> 1].toFixed(1)} ms, longest ${ms.at(-1).toFixed(1)} ms`);
  w.kill("SIGKILL"); await new Promise((r) => w.on("exit", r));
}
await shops.stop(); await db.end(); await base.stop(); fs.rmSync(dir, { recursive: true, force: true });
