// Twenty workers reach for fifty jobs at the same moment. Writes down who took what, and when. node race.mjs [file.json]
import fs from "node:fs";
import { connect, createTables, startDatabase } from "./db.mjs";
import { ask, take } from "./queue.mjs";
const dir = `${import.meta.dirname}/.data-race`; fs.rmSync(dir, { recursive: true, force: true });
const database = await startDatabase({ port: 54361, dir }), admin = connect(database.url); await createTables(admin);
for (let i = 0; i < 50; i++) await ask(admin, { camera: "Halmar HX-35 II", part: "Shutter curtain" });
const pools = Array.from({ length: 4 }, () => connect(database.url)); await Promise.all(pools.flatMap((p) => Array.from({ length: 5 }, () => p.query("select pg_sleep(0.05)")))); // twenty open connections
const start = performance.now(), taken = [];
await Promise.all(Array.from({ length: 20 }, async (_, w) => { for (let j; (j = await take(pools[w % 4])); ) taken.push({ worker: w + 1, job: j.id, ms: +(performance.now() - start).toFixed(2) }); }));
const run = { workers: 20, jobs: 50, taken: taken.length, different: new Set(taken.map((t) => t.job)).size, ms: taken.at(-1).ms, log: taken };
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(run)); console.log({ ...run, log: undefined }, "workers that got a job:", new Set(taken.map((t) => t.worker)).size);
await Promise.all(pools.map((p) => p.end())); await admin.end(); await database.stop(); fs.rmSync(dir, { recursive: true, force: true });
