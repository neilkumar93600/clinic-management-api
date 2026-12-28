import { app } from './app.js';
import { pool } from './config/db.js';
import { env } from './config/env.js';

const server = app.listen(env.PORT, (err) => {
  if (err) throw err;
  console.log(`API on http://localhost:${env.PORT}/api/v1, docs on http://localhost:${env.PORT}/docs`);
});

// Finish running requests and emails before exiting, but wait 10 seconds at most.
function shutdown() {
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await pool.end();
    // No process.exit() here: emails may still be sending. Node exits by itself when they are done.
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
