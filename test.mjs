// Every claim the episode makes, proved. npm test
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { connect, createTables, startDatabase } from "./db.mjs";
import { doors, patiently } from "./doors.mjs";
import { compare } from "./match.mjs";
import { ask, finish, take } from "./queue.mjs";
import { startSuppliers } from "./suppliers.mjs";
import { startWeb } from "./web.mjs";
import { answer, remote, work } from "./worker.mjs";

const Q = { camera: "Halmar HX-35 II", part: "Shutter curtain" }, dir = `${import.meta.dirname}/.data-test`;
const SECRET = "a-long-secret-only-for-these-tests-123456";
const PORT = Number(process.env.TEST_PORT ?? 54339);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), quiet = () => {};
let database, db, suppliers, web, list;
before(async () => { fs.rmSync(dir, { recursive: true, force: true }); database = await startDatabase({ port: PORT, dir }); db = connect(database.url); await createTables(db); suppliers = await startSuppliers({ port: PORT + 1, apiDelay: 20, pageDelay: 40 }); web = await startWeb(db, { port: 0, secret: SECRET }); list = doors(suppliers.url, 1500); });
after(async () => { await web.stop(); await suppliers.stop(); await db.end(); await database.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await db.query("truncate jobs, orders restart identity"); Object.assign(suppliers.state, { apiDelay: 20, pageDelay: 40, failNext: 0 }); });
const row = async (id) => (await db.query("select * from jobs where id = $1", [id])).rows[0];
const post = (path, data) => fetch(web.url + path, { method: "POST", body: JSON.stringify(data) });

test("the website answers 202 at once and asks no supplier", async () => {
  const calls = suppliers.state.calls, t = performance.now(), res = await post("/questions", Q);
  assert.equal(res.status, 202); assert.ok(performance.now() - t < 500); assert.equal(suppliers.state.calls, calls);
});
test("one job goes to one worker, even when twenty reach for fifty jobs together", async () => {
  for (let i = 0; i < 50; i++) await ask(db, Q);
  const pools = Array.from({ length: 4 }, () => connect(database.url)), got = [];
  await Promise.all(Array.from({ length: 20 }, async (_, i) => { for (let j; (j = await take(pools[i % 4])); ) got.push(j.id); }));
  await Promise.all(pools.map((p) => p.end()));
  assert.equal(got.length, 50); assert.equal(new Set(got).size, 50);
});
test("a second worker skips a locked row and does not wait behind it", async () => {
  const first = await ask(db, Q), second = await ask(db, Q), holder = await db.connect();
  await holder.query("begin"); await holder.query("select id from jobs where id = $1 for update", [first]);
  const taking = take(db), job = await Promise.race([taking, sleep(1000).then(() => "still waiting")]); // measured before the lock is let go
  await holder.query("rollback"); holder.release(); await taking;
  assert.equal(job.id, second);
});
test("a worker is killed in the middle, and the job comes back", async () => {
  suppliers.state.apiDelay = 1200; const id = await ask(db, Q);
  const run = () => spawn(process.execPath, [`${import.meta.dirname}/worker.mjs`], { env: { ...process.env, DATABASE_URL: database.url, SUPPLIERS_URL: suppliers.url, LEASE_SECONDS: "3" }, stdio: "ignore" });
  const a = run(); while ((await row(id)).status !== "running") await sleep(30);
  a.kill("SIGKILL"); await new Promise((r) => a.on("exit", r)); assert.equal((await row(id)).status, "running", "the board still says running");
  const b = run(); try { for (let i = 0; i < 100 && (await row(id)).status !== "done"; i++) await sleep(100); } finally { b.kill("SIGKILL"); }
  const r = await row(id); assert.equal(r.status, "done"); assert.equal(r.attempt, 2);
});
test("a slow worker that returns too late is refused", async () => {
  const id = await ask(db, Q), slow = await take(db); await db.query("update jobs set taken_at = now() - interval '2 minutes'");
  const fresh = await take(db); assert.equal(fresh.id, id); assert.equal(fresh.attempt, 2);
  assert.equal(await finish(db, slow, { found: ["old"] }), false); assert.equal(await finish(db, fresh, { found: ["new"] }), true);
  assert.deepEqual((await row(id)).answer, { found: ["new"] });
});
test("after three lost attempts it stops and asks for a person", async () => {
  const id = await ask(db, Q); for (let i = 0; i < 3; i++) { assert.ok(await take(db)); await db.query("update jobs set taken_at = now() - interval '2 minutes'"); }
  assert.equal(await take(db), null); assert.equal((await row(id)).status, "needs a person");
});
test("a supplier that fails is asked again, and each wait is longer", async () => {
  const waits = []; suppliers.state.failNext = 2;
  const offers = await patiently(() => list[0].ask(Q), { firstWait: 400, sleep: async (ms) => waits.push(ms) });
  assert.equal(offers.length, 2); assert.equal(waits.length, 2); assert.ok(waits[0] >= 200 && waits[0] <= 400 && waits[1] >= 400 && waits[1] <= 800);
});
test("a silent supplier is reported, and the others still answer", async () => {
  const r = await answer(Q, [{ supplier: "Silent", ask: async () => { throw new Error("answered 503"); } }, ...list], { firstWait: 1 });
  assert.deepEqual(r.silent, [{ supplier: "Silent", reason: "answered 503" }]); assert.equal(r.found.length, 3);
});
test("a page that changed is reported, never guessed", async () => {
  const good = suppliers.state.page;
  try {
    for (const at of [2, 3]) { // one new column, before the item or before the price
      suppliers.state.page = good.map((r) => r.toSpliced(at, 0, "Used"));
      const r = await answer(Q, list, { firstWait: 1 });
      assert.deepEqual(r.silent, [{ supplier: "Old Town Camera Spares", reason: "the page has changed" }]); assert.equal(r.found.length, 2);
    }
  } finally { suppliers.state.page = good; }
});
test("different names for one camera meet, and a different camera never does", () => {
  for (const n of ["Halmar HX-35 II", "HX35 MK2", "HX 35 Mark II", "hx-35 mkii"]) assert.equal(compare(Q.camera, n), "certain", n);
  assert.equal(compare(Q.camera, "HX-35"), "probable"); for (const n of ["Halmar HX-35 III", "HX-350 II", "HX-30 II"]) assert.equal(compare(Q.camera, n), "no", n);
});
test("three doors, one shape: certain matches first, the uncertain one says so", async () => {
  const id = await ask(db, Q); assert.equal(await work(db, list, quiet), true); const { found } = (await row(id)).answer;
  assert.deepEqual(found.map((o) => [o.sku, o.match, o.price]), [["C/118", "certain", 36.5], ["A-2201", "certain", 41.2], ["7710", "probable", 29.9]]);
});
test("pressing Order twice buys once", async () => {
  const id = await ask(db, Q); await work(db, list, quiet); const press = () => post("/orders", { key: "press-1", question: id, sku: "C/118" });
  const both = await Promise.all([press(), press()]); assert.deepEqual(both.map((r) => r.status).sort(), [200, 201]);
  assert.equal((await db.query("select count(*)::int n from orders")).rows[0].n, 1);
  assert.equal((await post("/orders", { key: "press-1", question: id, sku: "A-2201" })).status, 409);
});
const start = (args, env) => { const w = spawn(process.execPath, [`${import.meta.dirname}/worker.mjs`, ...args], { env: { ...process.env, DATABASE_URL: "", SUPPLIERS_URL: suppliers.url, ...env }, stdio: "ignore" }); w.gone = new Promise((r) => w.on("exit", r)); return w; };
const until = async (id, status, ms = 8000) => { const t = performance.now(); while ((await row(id)).status !== status) { assert.ok(performance.now() - t < ms, `not ${status} in time`); await sleep(20); } return performance.now() - t; };
const listening = async () => { for (let i = 0; i < 100; i++) { if ((await db.query("select 1 from pg_stat_activity where query = 'listen jobs'")).rowCount) return; await sleep(50); } assert.fail("nobody listens"); };
test("the clock: it does everything that waits, then stops by itself", async () => {
  const ids = [await ask(db, Q), await ask(db, Q), await ask(db, Q)];
  assert.equal(await start(["--once"], { DATABASE_URL: database.url }).gone, 0);
  for (const id of ids) assert.equal((await row(id)).status, "done");
});
test("two rounds of the clock that overlap never do a job twice", async () => {
  for (let i = 0; i < 6; i++) await ask(db, Q);
  await Promise.all([1, 2].map(() => start(["--once"], { DATABASE_URL: database.url }).gone));
  assert.deepEqual((await db.query("select status, attempt, count(*)::int n from jobs group by 1, 2")).rows, [{ status: "done", attempt: 1, n: 6 }]);
});
test("the bell: a sleeping worker wakes when the line is written", async () => {
  const w = start(["--listen"], { DATABASE_URL: database.url, IDLE_SECONDS: "60" });
  try { await listening(); await sleep(400); await until(await ask(db, Q), "done", 5000); } finally { w.kill("SIGKILL"); await w.gone; }
});
test("the bell can be missed: the slow round still finds the job", async () => {
  const w = start(["--listen"], { DATABASE_URL: database.url, IDLE_SECONDS: "2" });
  try { await listening(); await sleep(400); const { rows } = await db.query("insert into jobs (camera, part) values ($1, $2) returning id", [Q.camera, Q.part]); await until(rows[0].id, "done", 6000); } finally { w.kill("SIGKILL"); await w.gone; }
});
test("a worker on another machine needs only the website and the secret", async () => {
  const id = await ask(db, Q);
  assert.equal(await start(["--once"], { SITE_URL: web.url, WORKER_SECRET: SECRET }).gone, 0);
  assert.equal((await row(id)).status, "done"); assert.equal((await row(id)).answer.found.length, 3);
});
test("without the secret nothing is lent, and a late answer from far away is refused too", async () => {
  const id = await ask(db, Q); await assert.rejects(remote(web.url, "wrong").take(), /401/); assert.equal((await row(id)).status, "waiting");
  const far = remote(web.url, SECRET), slow = await far.take(); await db.query("update jobs set taken_at = now() - interval '2 minutes'");
  const fresh = await far.take(); assert.equal(fresh.attempt, 2);
  assert.equal(await far.finish(slow, { found: [] }), false); assert.equal(await far.finish(fresh, { found: [] }), true);
});
