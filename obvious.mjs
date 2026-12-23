// The obvious version, for chapter 3. It works, and the page has to wait for everyone. node obvious.mjs [file.json]
import fs from "node:fs";
import http from "node:http";
import { connect, createTables, startDatabase } from "./db.mjs";
import { doors } from "./doors.mjs";
import { startSuppliers } from "./suppliers.mjs";
import { startWeb } from "./web.mjs";

const suppliers = await startSuppliers({ port: 54372 }), log = [];
let press = 0, zero = performance.now();
const now = () => +((performance.now() - zero) / 1000).toFixed(4);
const timed = (door, n) => ({ ask: async (q) => { const e = { press: n, supplier: door.supplier, from: now() }; log.push(e); const r = await door.ask(q); e.to = now(); return r; } });

const server = http.createServer(async (req, res) => {
  const n = ++press, list = doors(suppliers.url).map((d) => timed(d, n));
  let question = ""; for await (const c of req) question += c;
  question = JSON.parse(question);

  const answers = await Promise.all(list.map((door) => door.ask(question)));
  res.end(JSON.stringify(answers.flat()));
});
await new Promise((ok) => server.listen(54373, "127.0.0.1", ok));

const Q = JSON.stringify({ camera: "Halmar HX-35 II", part: "Shutter curtain" });
const go = async (url) => { const from = now(), r = await fetch(url, { method: "POST", body: Q }); const body = await r.json(); return { from, to: now(), status: r.status, body }; };
const run = async (waits) => { press = 0; log.length = 0; suppliers.state.calls = 0; zero = performance.now(); const pages = await Promise.all(waits.map(async (w) => { await new Promise((r) => setTimeout(r, w)); return go("http://127.0.0.1:54373"); })); return { pages: pages.map(({ from, to, status, body }) => ({ from, to, status, offers: body.length })), asks: structuredClone(log), calls: suppliers.state.calls }; };
const once = await run([0]), twice = await run([0, 900]);

// the version that lets go, on the same machine
const dir = `${import.meta.dirname}/.data-obvious`; fs.rmSync(dir, { recursive: true, force: true });
const database = await startDatabase({ port: 54371, dir }), db = connect(database.url); await createTables(db);
const web = await startWeb(db, { port: 0 }), accepted = []; let reply, first;
for (let i = 0; i < 21; i++) { const t = performance.now(), r = await fetch(web.url + "/questions", { method: "POST", body: Q }); reply = { status: r.status, body: await r.json() }; first ??= reply.body; accepted.push(+(performance.now() - t).toFixed(2)); }
const sorted = [...accepted].sort((a, b) => a - b), result = { once, twice, accepted: { first: accepted[0], median: sorted[10], all: accepted }, reply: { status: reply.status, first } };
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(result));
console.log(JSON.stringify(result, null, 1));
await web.stop(); await db.end(); await database.stop(); server.closeAllConnections(); server.close(); await suppliers.stop(); fs.rmSync(dir, { recursive: true, force: true });
