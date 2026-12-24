# Ask every supplier

One question, three suppliers, one answer. The demo from the episode, for an invented camera workshop.

You need Node 22 or newer. Postgres comes with it.

    npm install
    npm start        # open http://127.0.0.1:4401
    npm test         # proves every claim in the episode
    ./prove.sh       # breaks each safeguard and shows the test that notices (macOS)

**Kill a worker:** `npm start` prints the worker numbers. Ask a question, run `kill -9 <number>` on the worker that took it, and the other one finishes the job when the loan runs out. For a quick look: `LEASE_SECONDS=12 npm start`.

**Make it yours:** answer the seven questions in [blueprint.md](blueprint.md), then start with `doors.mjs`. The loan in `queue.mjs` must be longer than your slowest honest job.

**Put it to work:** [DEPLOY.md](DEPLOY.md) shows when the worker can wake up, and three places where the system can live.

**This is a teaching demo.** It runs on your own computer and has no login. Add sign-in, HTTPS and backups before real people use it.

The workshop and the suppliers are invented. MIT license: use it, change it, sell what you build with it.
