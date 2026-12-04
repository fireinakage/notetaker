const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { attachUserMiddleware, createAuthRouter } = require('./auth');
const { createApiRouter } = require('./routes/api');

function createApp({ db, config, fetchImpl = fetch }) {
  const app = express();

  if (config.isProduction) {
    app.set('trust proxy', 1);
  }

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());
  app.use(attachUserMiddleware(db));

  app.use('/auth', createAuthRouter(db, config, fetchImpl));
  app.use('/api', createApiRouter(db, config, fetchImpl));

  const publicDir = path.resolve(__dirname, '..', 'public');
  app.use(express.static(publicDir));

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

module.exports = { createApp };
