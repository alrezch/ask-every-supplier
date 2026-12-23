// Three invented suppliers we host ourselves, so nobody's real website is touched.
// Each has a different door: an API, a web page, and a price list that arrives by email.
import http from "node:http";

const API = [
  { sku: "A-2201", fits: "Halmar HX-35 II", item: "Shutter curtain", price: 41.2, stock: 3 },
  { sku: "A-2207", fits: "Halmar HX-35 III", item: "Shutter curtain", price: 44.0, stock: 9 },
];
const PAGE = [
  ["C/118", "HX35 MK2", "Shutter curtain", "$36.50", "1"],
  ["C/121", "HX35 MK2", "Light seal kit", "$8.00", "14"],
];

export function startSuppliers({ port = 4402, apiDelay = 1000, pageDelay = 6000 } = {}) {
  const state = { apiDelay, pageDelay, failNext: 0, calls: 0, page: PAGE };
  const server = http.createServer(async (req, res) => {
    state.calls++;
    const url = new URL(req.url, "http://x");
    if (state.failNext > 0) { state.failNext--; return res.writeHead(503).end("busy"); }
    if (url.pathname === "/api/parts") {
      await new Promise((r) => setTimeout(r, state.apiDelay));
      const q = (url.searchParams.get("item") ?? "").toLowerCase();
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(API.filter((p) => p.item.toLowerCase() === q)));
    } else if (url.pathname === "/catalogue") {
      await new Promise((r) => setTimeout(r, state.pageDelay));
      res.writeHead(200, { "content-type": "text/html" }).end(`<h1>Old Town Camera Spares</h1><table>${state.page.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`);
    } else res.writeHead(404).end();
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok({ state, url: `http://127.0.0.1:${port}`, stop: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) })));
}
