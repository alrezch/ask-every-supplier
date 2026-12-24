// What people touch. It never asks a supplier itself.
import fs from "node:fs";
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { connect, createTables } from "./db.mjs";
import { ask, finish, giveBack, take } from "./queue.mjs";

const body = async (req, most = 10_000) => { let s = ""; for await (const c of req) { s += c; if (s.length > most) throw new Error("too long"); } return JSON.parse(s || "{}"); };
const text = (v) => typeof v === "string" && v.trim().length > 0 && v.length <= 200;

/** A worker in another place shows a long shared secret. Without one set, that entrance stays closed. */
const known = (req, secret) => {
  const given = Buffer.from(req.headers.authorization ?? ""), expected = Buffer.from(`Bearer ${secret}`);
  return secret?.length >= 32 && given.length === expected.length && timingSafeEqual(given, expected);
};

export function startWeb(db, { port = 4401, host = "127.0.0.1", secret = process.env.WORKER_SECRET } = {}) {
  const server = http.createServer(async (req, res) => {
    const send = (code, data) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(data));
    try {
      const path = new URL(req.url, "http://x").pathname;
      if (req.method === "GET" && path === "/") return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(fs.readFileSync(`${import.meta.dirname}/page.html`));

      if (req.method === "POST" && path === "/questions") {
        const { camera, part } = await body(req);
        if (!text(camera) || !text(part)) return send(400, { error: "camera and part are needed" });
        return send(202, { id: await ask(db, { camera, part }), status: "waiting" }); // accepted, not finished
      }

      // A worker that lives somewhere else. It always calls us, so its own machine needs no open door.
      if (req.method === "POST" && path.startsWith("/worker/")) {
        if (!known(req, secret)) return send(401, { error: "not allowed" });
        if (path === "/worker/next") return send(200, { job: await take(db) });
        const job = { id: Number(path.match(/^\/worker\/jobs\/(\d{1,15})$/)?.[1]) };
        if (!job.id) return send(404, { error: "not found" });
        const { attempt, answer } = await body(req, 1_000_000);
        if (!Number.isSafeInteger(attempt) || (answer && !Array.isArray(answer.found))) return send(400, { error: "attempt and answer are needed" });
        job.attempt = attempt;
        if (!answer) return await giveBack(db, job), send(200, { saved: false });
        const saved = await finish(db, job, answer);
        return send(saved ? 200 : 409, { saved });
      }

      const id = path.match(/^\/questions\/(\d{1,15})$/)?.[1];
      if (req.method === "GET" && id) {
        const { rows } = await db.query("select id::int, camera, part, status, attempt, answer from jobs where id = $1", [id]);
        return rows[0] ? send(200, rows[0]) : send(404, { error: "no such question" });
      }

      // The hand: a person chose an offer and pressed Order. The same key twice buys once.
      if (req.method === "POST" && path === "/orders") {
        const { key, question, sku } = await body(req);
        if (!text(key) || !Number.isSafeInteger(question) || !text(sku)) return send(400, { error: "key, question and sku are needed" });
        const { rows } = await db.query("select answer from jobs where id = $1 and status = 'done'", [question]);
        const offer = rows[0]?.answer.found.find((o) => o.sku === sku); // the price comes from our own record, never from the browser
        if (!offer) return send(404, { error: "no such offer" });
        const made = await db.query("insert into orders (key, job_id, supplier, sku, price) values ($1, $2, $3, $4, $5) on conflict (key) do nothing", [key, question, offer.supplier, offer.sku, offer.price]);
        const order = (await db.query("select key, job_id::int as question, supplier, sku, price from orders where key = $1", [key])).rows[0];
        if (order.question !== question || order.sku !== sku) return send(409, { error: "this key was used for another order" });
        return send(made.rowCount ? 201 : 200, order);
      }
      send(404, { error: "not found" });
    } catch (error) {
      console.error("web:", error.message);
      if (!res.headersSent) send(error instanceof SyntaxError ? 400 : 500, { error: "something went wrong" });
    }
  });
  return new Promise((ok) => server.listen(port, host, () => ok({ url: `http://${host}:${server.address().port}`, stop: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) })));
}

// The website alone: DATABASE_URL=… node web.mjs
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = connect(process.env.DATABASE_URL);
  await createTables(db);
  console.log(`website: ${(await startWeb(db, { port: Number(process.env.PORT ?? 4401), host: process.env.HOST })).url}`);
}
