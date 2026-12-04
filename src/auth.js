const crypto = require('node:crypto');
const express = require('express');

const SESSION_COOKIE_NAME = 'cordnotes_session';
const OAUTH_STATE_COOKIE_NAME = 'cordnotes_oauth_state';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Create a signed state value (nonce.hmac) to protect GitHub OAuth against CSRF.
 */
function signState(nonce, secret) {
  const sig = crypto.createHmac('sha256', secret).update(nonce).digest('hex');
  return `${nonce}.${sig}`;
}

function verifySignedState(value, secret) {
  if (typeof value !== 'string') return null;
  const dotIdx = value.indexOf('.');
  if (dotIdx <= 0) return null;
  const nonce = value.slice(0, dotIdx);
  const sig = value.slice(dotIdx + 1);
  const expected = crypto.createHmac('sha256', secret).update(nonce).digest('hex');
  return safeEqualStrings(sig, expected) ? nonce : null;
}

function upsertGithubUser(db, profile) {
  const now = new Date().toISOString();
  const githubId = String(profile.id);
  const login = String(profile.login);
  const name = profile.name ? String(profile.name) : null;
  const avatarUrl = profile.avatar_url ? String(profile.avatar_url) : null;

  db.prepare(`
    INSERT INTO users (github_id, github_login, github_name, avatar_url, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(github_id) DO UPDATE SET
      github_login = excluded.github_login,
      github_name = excluded.github_name,
      avatar_url = excluded.avatar_url,
      updated_at = excluded.updated_at
  `).run(githubId, login, name, avatarUrl, now, now);

  return db.prepare('SELECT id, github_id, github_login, github_name, avatar_url, created_at FROM users WHERE github_id = ?').get(githubId);
}

function createSession(db, userId) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, userId, expiresAt, now.toISOString());

  return rawToken;
}

function getSessionUser(db, rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const tokenHash = hashToken(rawToken);
  const row = db.prepare(`
    SELECT u.id, u.github_id, u.github_login, u.github_name, u.avatar_url, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash);

  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return {
    id: row.id,
    githubId: row.github_id,
    login: row.github_login,
    name: row.github_name,
    avatarUrl: row.avatar_url,
  };
}

function attachUserMiddleware(db) {
  return (req, _res, next) => {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    req.user = getSessionUser(db, rawToken);
    next();
  };
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in with GitHub.' });
  }
  return next();
}

function createAuthRouter(db, config, fetchImpl = fetch) {
  const router = express.Router();

  const cookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/',
  };

  router.get('/github', (_req, res) => {
    if (!config.githubOAuthConfigured) {
      return res.redirect('/?auth_error=github_not_configured');
    }

    const nonce = crypto.randomBytes(24).toString('hex');
    const signedState = signState(nonce, config.sessionSecret);

    res.cookie(OAUTH_STATE_COOKIE_NAME, signedState, {
      ...cookieOptions,
      maxAge: OAUTH_STATE_TTL_MS,
    });

    const params = new URLSearchParams({
      client_id: config.githubClientId,
      redirect_uri: `${config.baseUrl}/auth/github/callback`,
      scope: 'read:user',
      state: nonce,
    });

    return res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
  });

  router.get('/github/callback', async (req, res) => {
    if (!config.githubOAuthConfigured) {
      return res.redirect('/?auth_error=github_not_configured');
    }

    const { code, state, error } = req.query;
    if (error) {
      res.clearCookie(OAUTH_STATE_COOKIE_NAME, cookieOptions);
      return res.redirect(`/?auth_error=${encodeURIComponent(String(error))}`);
    }

    const stateCookie = req.cookies?.[OAUTH_STATE_COOKIE_NAME];
    res.clearCookie(OAUTH_STATE_COOKIE_NAME, cookieOptions);

    const expectedNonce = verifySignedState(stateCookie, config.sessionSecret);
    if (!expectedNonce || !safeEqualStrings(String(state || ''), expectedNonce)) {
      return res.redirect('/?auth_error=invalid_state');
    }

    if (!code) {
      return res.redirect('/?auth_error=missing_code');
    }

    try {
      const tokenRes = await fetchImpl('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: config.githubClientId,
          client_secret: config.githubClientSecret,
          code: String(code),
          redirect_uri: `${config.baseUrl}/auth/github/callback`,
        }),
      });

      if (!tokenRes.ok) {
        return res.redirect('/?auth_error=token_exchange_failed');
      }

      const tokenData = await tokenRes.json();
      if (!tokenData.access_token) {
        return res.redirect('/?auth_error=no_access_token');
      }

      const userRes = await fetchImpl('https://api.github.com/user', {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${tokenData.access_token}`,
          'User-Agent': 'CordNotes-App',
        },
      });

      if (!userRes.ok) {
        return res.redirect('/?auth_error=github_profile_failed');
      }

      const profile = await userRes.json();
      if (!profile || !profile.id || !profile.login) {
        return res.redirect('/?auth_error=invalid_github_profile');
      }

      const user = upsertGithubUser(db, profile);
      const sessionToken = createSession(db, user.id);

      res.cookie(SESSION_COOKIE_NAME, sessionToken, {
        ...cookieOptions,
        maxAge: SESSION_TTL_MS,
      });

      return res.redirect('/');
    } catch {
      return res.redirect('/?auth_error=oauth_exception');
    }
  });

  router.post('/demo', (req, res) => {
    if (!config.demoLoginEnabled) {
      return res.status(403).json({ error: 'Demo login is disabled. Set ENABLE_DEMO_LOGIN=true in .env to enable.' });
    }

    const user = upsertGithubUser(db, {
      id: 'demo-user-1',
      login: 'demo-github-user',
      name: 'Demo User (Local)',
      avatar_url: 'https://avatars.githubusercontent.com/u/9919?v=4',
    });

    const sessionToken = createSession(db, user.id);
    res.cookie(SESSION_COOKIE_NAME, sessionToken, {
      ...cookieOptions,
      maxAge: SESSION_TTL_MS,
    });

    return res.json({ ok: true });
  });

  router.post('/logout', (req, res) => {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (rawToken) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
    }
    res.clearCookie(SESSION_COOKIE_NAME, cookieOptions);
    return res.json({ ok: true });
  });

  return router;
}

module.exports = {
  SESSION_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  attachUserMiddleware,
  requireAuth,
  createAuthRouter,
  upsertGithubUser,
  createSession,
  signState,
};
