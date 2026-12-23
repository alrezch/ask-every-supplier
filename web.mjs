// What people touch. It never asks a supplier itself.
import fs from "node:fs";
import http from "node:http";
import { ask } from "./queue.mjs";

const body = async (req) => { let s = ""; for await (const c of req) { s += c; if (s.length > 10_000) throw new Error("too long"); } return JSON.parse(s || "{}"); };
const text = (v) => typeof v === "string" && v.trim().length > 0 && v.length <= 200;

export function startWeb(db, { port = 4401 } = {}) {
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
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${server.address().port}`, stop: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) })));
}
