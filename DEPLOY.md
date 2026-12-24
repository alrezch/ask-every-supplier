# Put it to work

The design does not change here. Two decisions do: when the worker wakes up, and where the three parts (website, table, worker) live.

## 1. When does the worker wake up?

| | Command | A new line waits | Good for | Watch out for |
|---|---|---|---|---|
| **The clock** | `node worker.mjs --once`, started by a schedule | until the next start | lists and reports, jobs that can wait | a run can be missed or start twice, so every run looks at everything that waits |
| **The round** | `IDLE_SECONDS=20 node worker.mjs` | up to the pause you choose | most systems | it must stay on |
| **The bell** | `node worker.mjs --listen` | about 4 ms in our test (`node measure-wake.mjs`) | someone is waiting at the screen | a bell nobody hears is lost, so a slow round (60 s) stays behind it |

The bell needs a direct connection to Postgres that stays open. A connection pool in *transaction mode* does not keep one.

## 2. Where does it live?

| | Website | Table | Worker | Move up when |
|---|---|---|---|---|
| **Level 1: your computer** | your computer | your computer | the clock (`deploy/crontab.example`) | the computer sleeps and someone else needs the answer |
| **Level 2: one small server** | `deploy/website.service` | the same server, copied away every night | `deploy/worker.service` | the line gets long, or one broken part stops the others |
| **Level 3: three homes** | a website host | a managed Postgres with backups | its own small server | you probably don't have to |

**Settings**

| Setting | Website | Worker next to the database | Worker on another machine |
|---|---|---|---|
| `DATABASE_URL` | yes | yes | **no** |
| `WORKER_SECRET` (32 characters or more) | yes, for level 3 | no | yes, the same one |
| `SITE_URL` | no | no | yes |
| `SUPPLIERS_URL` | no | yes | yes |

Create a secret with `openssl rand -hex 32`. Never put it in the code.

On level 3 the worker always calls the website, and the website never calls the worker. So the worker's machine needs no open door for it, and a stolen worker does not have the database password.

**Can a website host run the worker too?** Only if a job is always shorter than the host's time limit. Check the limit first: on Vercel, for example, it is [300 seconds by default](https://vercel.com/docs/functions/configuring-functions/duration). `web.mjs` here is a plain Node server, so a serverless host needs its routes rewritten as functions. The queue and the worker stay as they are.

## 3. Before real people use it

- Add sign-in, and HTTPS in front of the website. `web.mjs` listens only on its own machine until you set `HOST`.
- Copy the table every night to **another** place, and try once to bring it back. A copy nobody has restored is only a hope.
- Let something tell you when jobs say `needs a person`, or when the oldest `waiting` line is too old:
  `select count(*) from jobs where status = 'needs a person' or (status = 'waiting' and created_at < now() - interval '10 minutes');`
- Only change `LEASE_SECONDS` together with your slowest honest job.

**Tested:** all three wake-ups and the worker with only `SITE_URL` and `WORKER_SECRET` (`npm test`). **Not yet tested:** the two service files on a real Linux server.

Sources: [NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html), [LISTEN](https://www.postgresql.org/docs/current/sql-listen.html), [systemd services](https://man7.org/linux/man-pages/man5/systemd.service.5.html), [cron jobs that are missed or doubled](https://vercel.com/docs/cron-jobs/manage-cron-jobs), [pg_dump](https://www.postgresql.org/docs/current/backup-dump.html), [pool modes](https://supabase.com/docs/guides/database/connecting-to-postgres).
