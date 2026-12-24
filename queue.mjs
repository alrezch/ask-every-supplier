// The place to wait. A job is never given away, only lent.
// Longer than the slowest honest job: two suppliers, three tries of ten seconds each, plus the waits.
export const LEASE_SECONDS = Number(process.env.LEASE_SECONDS ?? 90);
export const MAX_ATTEMPTS = 3;

export async function ask(db, { camera, part }) {
  // The knock: a listening worker wakes at once. If nobody listens, the row is still there.
  const { rows } = await db.query("with j as (insert into jobs (camera, part) values ($1, $2) returning id) select id, pg_notify('jobs', id::text) from j", [camera, part]);
  return Number(rows[0].id);
}

/** Lends the oldest free job to one worker. A job whose loan ran out counts as free. */
export async function take(db, lease = LEASE_SECONDS) {
  await db.query(
    `update jobs set status = 'needs a person'
     where status = 'running' and attempt >= $2 and taken_at < now() - make_interval(secs => $1)`,
    [lease, MAX_ATTEMPTS],
  );
  const { rows } = await db.query(
    `update jobs
     set status = 'running', taken_at = now(), attempt = attempt + 1
     where id = (
       select id from jobs
       where status = 'waiting'
          or (status = 'running' and taken_at < now() - make_interval(secs => $1))
       order by id
       limit 1
       for update skip locked
     )
     returning id, camera, part, attempt`,
    [lease],
  );
  return rows[0] ? { ...rows[0], id: Number(rows[0].id) } : null;
}

/** Brings an answer back. Refused (false) when the job was lent again in the meantime. */
export async function finish(db, job, answer) {
  const { rowCount } = await db.query(
    "update jobs set status = 'done', answer = $3 where id = $1 and attempt = $2 and status = 'running'",
    [job.id, job.attempt, JSON.stringify(answer)],
  );
  return rowCount === 1;
}

/** Nobody could answer: back in the queue, or to a person after the last attempt. */
export async function giveBack(db, job) {
  await db.query(
    `update jobs set status = case when attempt >= $3 then 'needs a person' else 'waiting' end
     where id = $1 and attempt = $2 and status = 'running'`,
    [job.id, job.attempt, MAX_ATTEMPTS],
  );
}
