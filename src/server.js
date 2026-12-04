require('dotenv').config();
const { loadConfig } = require('./config');
const { initDatabase } = require('./db');
const { createApp } = require('./app');

const config = loadConfig();
const db = initDatabase(config.dbPath);
const app = createApp({ db, config });

if (!config.hasExplicitSessionSecret) {
  console.warn('[CordNotes] Warning: SESSION_SECRET is not set in .env; using an ephemeral secret for this run.');
}
if (!config.githubOAuthConfigured) {
  console.warn('[CordNotes] GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to .env.');
}

app.listen(config.port, () => {
  console.log(`CordNotes running at ${config.baseUrl}`);
});
