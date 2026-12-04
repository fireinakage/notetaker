const crypto = require('node:crypto');
const path = require('node:path');

/**
 * Build runtime configuration from environment variables (or overrides for tests).
 * @param {NodeJS.ProcessEnv} [env=process.env]
 */
function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || '3000', 10) || 3000;
  const baseUrl = (env.BASE_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  const githubClientId = (env.GITHUB_CLIENT_ID || '').trim();
  const githubClientSecret = (env.GITHUB_CLIENT_SECRET || '').trim();
  const discordBotToken = (env.DISCORD_BOT_TOKEN || '').trim();
  const sessionSecret = (env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
  const dbPath = env.DB_PATH
    ? path.resolve(env.DB_PATH)
    : path.resolve(process.cwd(), 'data', 'notetaker.db');

  return {
    port,
    baseUrl,
    nodeEnv: env.NODE_ENV || 'development',
    isProduction: env.NODE_ENV === 'production',
    sessionSecret,
    hasExplicitSessionSecret: Boolean((env.SESSION_SECRET || '').trim()),
    githubClientId,
    githubClientSecret,
    githubOAuthConfigured: Boolean(githubClientId && githubClientSecret),
    discordBotToken,
    discordLookupConfigured: Boolean(discordBotToken),
    demoLoginEnabled: String(env.ENABLE_DEMO_LOGIN || '').toLowerCase() === 'true',
    dbPath,
  };
}

module.exports = { loadConfig };
