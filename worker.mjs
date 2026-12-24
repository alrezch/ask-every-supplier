// The one who carries. Run as many as you like: node worker.mjs
import { pathToFileURL } from "node:url";
import { connect } from "./db.mjs";
import { doors, patiently } from "./doors.mjs";
import { compare } from "./match.mjs";
import { finish, giveBack, take } from "./queue.mjs";

/** Asks every supplier, one at a time, in the order the shop trusts them. */
export async function answer(job, list, wait) {
  const found = [], silent = [];
  for (const door of list) {
    try {
      for (const offer of await patiently(() => door.ask(job), wait)) {
        const match = compare(job.camera, offer.fits);
        if (match !== "no") found.push({ ...offer, match });
      }
    } catch (error) {
      silent.push({ supplier: door.supplier, reason: error.message }); // say so, never hide it
    }
  }
  found.sort((a, b) => (a.match === b.match ? a.price - b.price : a.match === "certain" ? -1 : 1));
  return { found, silent, asked: list.length };
}

/** The line, when the worker can reach the database itself. */
const direct = (db) => ({ take: () => take(db), finish: (job, result) => finish(db, job, result), giveBack: (job) => giveBack(db, job) });

/** The same line, when the worker lives somewhere else: it asks the website, and never sees the database. */
export function remote(site, secret) {
  const call = async (path, data = {}) => {
    const res = await fetch(site + path, { method: "POST", headers: { authorization: `Bearer ${secret}` }, body: JSON.stringify(data), signal: AbortSignal.timeout(30_000) });
    if (!res.ok && res.status !== 409) throw new Error(`the website answered ${res.status}`);
    return res.json();
  };
  return {
    take: async () => (await call("/worker/next")).job,
    finish: async (job, answer) => (await call(`/worker/jobs/${job.id}`, { attempt: job.attempt, answer })).saved,
    giveBack: (job) => call(`/worker/jobs/${job.id}`, { attempt: job.attempt }),
  };
}

export async function work(from, list, log = console.log) {
  const line = from.take ? from : direct(from), job = await line.take();
  if (!job) return false;
  log(`took job ${job.id}, attempt ${job.attempt}`);
  const result = await answer(job, list);
  if (result.silent.length === list.length) {
    await line.giveBack(job);
    log(`job ${job.id}: nobody answered`);
  } else log((await line.finish(job, result)) ? `job ${job.id} done: ${result.found.length} offers` : `job ${job.id}: came back too late, refused`);
  return true;
}

// When does it wake up?
//   node worker.mjs            the round:  look every IDLE_SECONDS (half a second here)
//   node worker.mjs --listen   the bell:   the database rings when a line is written, and a slow round catches what it missed
//   node worker.mjs --once     the clock:  do everything that waits, then stop. A schedule starts it again
// Set SITE_URL and WORKER_SECRET instead of DATABASE_URL, and the worker can live on another machine (the round or the clock).
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { DATABASE_URL, SITE_URL, WORKER_SECRET, SUPPLIERS_URL } = process.env, once = process.argv.includes("--once"), listen = process.argv.includes("--listen");
  if (listen && SITE_URL) throw new Error("the bell needs the database: use the round or the clock with SITE_URL");
  const db = SITE_URL ? null : connect(DATABASE_URL), from = db ?? remote(SITE_URL, WORKER_SECRET), list = doors(SUPPLIERS_URL), me = `worker ${process.pid}:`;
  const log = (m) => console.log(me, m), idle = Number(process.env.IDLE_SECONDS ?? (listen ? 60 : 0.5)) * 1000;
  let rung = false, wake = () => {};
  if (listen) {
    const bell = await db.connect();
    bell.on("notification", () => { rung = true; wake(); });
    bell.on("error", () => process.exit(1)); // the line to the database is gone: stop, and let the service start us again
    await bell.query("listen jobs");
  }
  if (once) {
    while (await work(from, list, log));
    await db?.end();
  } else for (;;) {
    rung = false;
    const busy = await work(from, list, log).catch((e) => console.error(me, e.message));
    if (!busy && !rung) await new Promise((r) => { wake = r; setTimeout(r, idle); });
  }
}
