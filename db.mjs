// A real Postgres, started from node_modules. Set DATABASE_URL to use your own instead.
import fs from "node:fs";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

const here = import.meta.dirname;

export async function startDatabase({ port = 54331, dir = `${here}/.data` } = {}) {
  if (process.env.DATABASE_URL) return { url: process.env.DATABASE_URL, stop: async () => {} };
  const server = new EmbeddedPostgres({ databaseDir: dir, port, user: "demo", password: "demo", persistent: true, onLog: () => {}, onError: () => {} });
  if (!fs.existsSync(`${dir}/PG_VERSION`)) await server.initialise();
  await server.start();
  return { url: `postgres://demo:demo@127.0.0.1:${port}/postgres`, stop: () => server.stop() };
}

export const connect = (url) => new pg.Pool({ connectionString: url, max: 5 });
export const createTables = (db) => db.query(fs.readFileSync(`${here}/schema.sql`, "utf8"));
