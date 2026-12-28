import { app } from './app.js';
import { pool } from './config/db.js';
import { env } from './config/env.js';

const server = app.listen(env.PORT, (err) => {
  if (err) throw err;
  console.log(`API on http://localhost:${env.PORT}/api/v1, docs on http://localhost:${env.PORT}/docs`);
});

// Finish running requests before exiting, but wait 10 seconds at most.
function shutdown() {
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
