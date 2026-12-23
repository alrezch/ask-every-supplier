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

export async function work(db, list, log = console.log) {
  const job = await take(db);
  if (!job) return false;
  log(`took job ${job.id}, attempt ${job.attempt}`);
  const result = await answer(job, list);
  if (result.silent.length === list.length) {
    await giveBack(db, job);
    log(`job ${job.id}: nobody answered`);
  } else log((await finish(db, job, result)) ? `job ${job.id} done: ${result.found.length} offers` : `job ${job.id}: came back too late, refused`);
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = connect(process.env.DATABASE_URL), list = doors(process.env.SUPPLIERS_URL), me = `worker ${process.pid}:`;
  for (;;) {
    const busy = await work(db, list, (m) => console.log(me, m)).catch((e) => console.error(me, e.message));
    if (!busy) await new Promise((r) => setTimeout(r, 500));
  }
}
