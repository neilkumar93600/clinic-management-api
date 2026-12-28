import { readFile } from 'node:fs/promises';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';
import { pool } from './config/db.js';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import routes from './routes.js';

const apiDocs = parse(await readFile(new URL('../docs/swagger.yaml', import.meta.url), 'utf8'));

export const app = express();

app.set('trust proxy', env.TRUST_PROXY);
// Not forcing HTTPS here lets /docs work over plain http in development
app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (err) {
    console.error('Health check failed:', err.code); // the message can contain the database user and host
    res.status(503).json({ status: 'unavailable' });
  }
});
app.use('/docs', swaggerUi.serve, swaggerUi.setup(apiDocs));

app.use('/api/v1', (req, res, next) => {
  res.set('Cache-Control', 'no-store'); // responses contain health data
  next();
});
app.use('/api/v1', express.json(), routes);

app.use(notFound);
app.use(errorHandler);
