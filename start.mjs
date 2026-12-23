// Everything at once: the database, three pretend suppliers, the website and two workers.
import { spawn } from "node:child_process";
import { connect, createTables, startDatabase } from "./db.mjs";
import { startSuppliers } from "./suppliers.mjs";
import { startWeb } from "./web.mjs";

const database = await startDatabase(), db = connect(database.url);
await createTables(db);
const suppliers = await startSuppliers(), web = await startWeb(db);
const workers = [1, 2].map(() => spawn(process.execPath, [`${import.meta.dirname}/worker.mjs`], { stdio: "inherit", env: { ...process.env, DATABASE_URL: database.url, SUPPLIERS_URL: suppliers.url } }));
console.log(`\nOpen ${web.url}\nWorkers: ${workers.map((w) => w.pid).join(" and ")}. Kill one while it works (kill -9 <number>) and watch the job come back after 90 seconds.\n`);
let stopping = false;
const stop = async () => { if (stopping) return; stopping = true; workers.forEach((w) => w.kill()); await web.stop(); await suppliers.stop(); await db.end(); await database.stop(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
