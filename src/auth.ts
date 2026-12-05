import {
  getBaseUrl,
  isHttpsRequest,
  jsonResponse,
  parseCookies,
  redirectResponse,
  serializeCookie,
} from "./http.ts";

export const SESSION_COOKIE_NAME = "cordnotes_session";
export const OAUTH_STATE_COOKIE_NAME = "cordnotes_oauth_state";
export const DISCORD_OAUTH_STATE_COOKIE_NAME = "cordnotes_discord_oauth_state";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const OAUTH_STATE_TTL_SECONDS = 10 * 60;

export interface AuthUser {
  id: number;
  githubId: string;
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface RuntimeEnv {
  DB: D1Database;
  FILES?: R2Bucket;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  ENABLE_DEMO_LOGIN?: string;
  ALLOWED_GITHUB_USERS?: string;
  ADMIN_GITHUB_USERS?: string;
  BASE_URL?: string;
}

export function getEnvAllowedGithubUsers(env: RuntimeEnv): string[] {
  if (!env.ALLOWED_GITHUB_USERS?.trim()) return [];
  return env.ALLOWED_GITHUB_USERS.split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function isGithubUserWhitelisted(
  env: RuntimeEnv,
  login: string,
  githubId?: string,
): Promise<boolean> {
  if (
    githubId === "demo-user-1" &&
    String(env.ENABLE_DEMO_LOGIN || "").toLowerCase() === "true"
  ) {
    return true;
  }

  const normalizedLogin = login.trim().toLowerCase();
  const normalizedId = (githubId || "").trim().toLowerCase();
  const envAllowed = getEnvAllowedGithubUsers(env).map((entry) => entry.toLowerCase());
  if (
    envAllowed.includes(normalizedLogin) ||
    (normalizedId && envAllowed.includes(normalizedId))
  ) {
    return true;
  }

  const row = await env.DB.prepare(
    `SELECT 1 FROM whitelisted_users WHERE LOWER(github_login) = LOWER(?) LIMIT 1`,
  )
    .bind(login.trim())
    .first();
  return Boolean(row);
}

export async function isWhitelistAdmin(env: RuntimeEnv, user: AuthUser): Promise<boolean> {
  if (user.githubId === "demo-user-1") {
    return String(env.ENABLE_DEMO_LOGIN || "").toLowerCase() === "true";
  }

  if (env.ADMIN_GITHUB_USERS?.trim()) {
    const admins = env.ADMIN_GITHUB_USERS.split(/[\s,]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return admins.includes(user.login.toLowerCase()) || admins.includes(user.githubId);
  }

  const firstWhitelist = await env.DB.prepare(
    `SELECT github_login FROM whitelisted_users ORDER BY id ASC LIMIT 1`,
  ).first<{ github_login: string }>();

  if (firstWhitelist) {
    return firstWhitelist.github_login.toLowerCase() === user.login.toLowerCase();
  }

  const envAllowed = getEnvAllowedGithubUsers(env);
  if (envAllowed.length > 0) {
    return envAllowed[0].toLowerCase() === user.login.toLowerCase() || envAllowed[0] === user.githubId;
  }

  const firstUser = await env.DB.prepare(
    `SELECT id FROM users WHERE github_id != 'demo-user-1' ORDER BY id ASC LIMIT 1`,
  ).first<{ id: number }>();

  return firstUser ? firstUser.id === user.id : false;
}

const encoder = new TextEncoder();

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomHex(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return toHex(digest);
}

async function hmacSha256Hex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return toHex(sig);
}

async function timingSafeEqualStrings(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(hashA, hashB);
}

async function signState(nonce: string, secret: string): Promise<string> {
  const sig = await hmacSha256Hex(secret, nonce);
  return `${nonce}.${sig}`;
}

async function verifySignedState(value: string | undefined, secret: string): Promise<string | null> {
  if (!value) return null;
  const dotIdx = value.indexOf(".");
  if (dotIdx <= 0) return null;
  const nonce = value.slice(0, dotIdx);
  const sig = value.slice(dotIdx + 1);
  const expected = await hmacSha256Hex(secret, nonce);
  return (await timingSafeEqualStrings(sig, expected)) ? nonce : null;
}

export function isGithubOAuthConfigured(env: RuntimeEnv): boolean {
  return Boolean(env.GITHUB_CLIENT_ID?.trim() && env.GITHUB_CLIENT_SECRET?.trim());
}

export function isDiscordOAuthConfigured(env: RuntimeEnv): boolean {
  return Boolean(env.DISCORD_CLIENT_ID?.trim() && env.DISCORD_CLIENT_SECRET?.trim());
}

function getSessionSecret(env: RuntimeEnv): string | null {
  const s = env.SESSION_SECRET?.trim();
  return s || null;
}

interface GithubUserPayload {
  id: string | number;
  login: string;
  name?: string | null;
  avatar_url?: string | null;
}

async function upsertGithubUser(db: D1Database, profile: GithubUserPayload): Promise<AuthUser> {
  const now = new Date().toISOString();
  const githubId = String(profile.id);
  const login = String(profile.login);
  const name = profile.name ? String(profile.name) : null;
  const avatarUrl = profile.avatar_url ? String(profile.avatar_url) : null;

  await db
    .prepare(
      `INSERT INTO users (github_id, github_login, github_name, avatar_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(github_id) DO UPDATE SET
         github_login = excluded.github_login,
         github_name = excluded.github_name,
         avatar_url = excluded.avatar_url,
         updated_at = excluded.updated_at`,
    )
    .bind(githubId, login, name, avatarUrl, now, now)
    .run();

  const userRow = await db
    .prepare(
      `SELECT id, github_id, github_login, github_name, avatar_url
       FROM users WHERE github_id = ?`,
    )
    .bind(githubId)
    .first<{
      id: number;
      github_id: string;
      github_login: string;
      github_name: string | null;
      avatar_url: string | null;
    }>();

  if (!userRow) {
    throw new Error("Failed to load user after upsert");
  }

  return {
    id: userRow.id,
    githubId: userRow.github_id,
    login: userRow.github_login,
    name: userRow.github_name,
    avatarUrl: userRow.avatar_url,
  };
}

async function createSession(db: D1Database, userId: number): Promise<string> {
  const rawToken = randomHex(32);
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString();

  await db
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(tokenHash, userId, expiresAt, now.toISOString())
    .run();

  return rawToken;
}

export async function getSessionUser(request: Request, env: RuntimeEnv): Promise<AuthUser | null> {
  const cookies = parseCookies(request.headers.get("cookie"));
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(
    `SELECT u.id, u.github_id, u.github_login, u.github_name, u.avatar_url, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<{
      id: number;
      github_id: string;
      github_login: string;
      github_name: string | null;
      avatar_url: string | null;
      expires_at: string;
    }>();

  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }

  const whitelisted = await isGithubUserWhitelisted(env, row.github_login, row.github_id);
  if (!whitelisted) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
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

export async function handleAuthRoute(
  request: Request,
  url: URL,
  env: RuntimeEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response | null> {
  const secure = isHttpsRequest(request);
  const baseUrl = getBaseUrl(request, env.BASE_URL);

  if (url.pathname === "/auth/github" && request.method === "GET") {
    if (!isGithubOAuthConfigured(env)) {
      return redirectResponse("/?auth_error=github_not_configured");
    }

    const secret = getSessionSecret(env);
    if (!secret) {
      return redirectResponse("/?auth_error=missing_session_secret");
    }

    const nonce = randomHex(24);
    const signedState = await signState(nonce, secret);

    const stateCookie = serializeCookie(OAUTH_STATE_COOKIE_NAME, signedState, {
      httpOnly: true,
      sameSite: "Lax",
      secure,
      path: "/",
      maxAge: OAUTH_STATE_TTL_SECONDS,
    });

    const params = new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID!.trim(),
      redirect_uri: `${baseUrl}/auth/github/callback`,
      scope: "read:user",
      state: nonce,
    });

    return redirectResponse(`https://github.com/login/oauth/authorize?${params.toString()}`, [
      stateCookie,
    ]);
  }

  if (url.pathname === "/auth/github/callback" && request.method === "GET") {
    const clearStateCookie = serializeCookie(OAUTH_STATE_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "Lax",
      secure,
      path: "/",
      maxAge: 0,
    });

    if (!isGithubOAuthConfigured(env)) {
      return redirectResponse("/?auth_error=github_not_configured", [clearStateCookie]);
    }

    const secret = getSessionSecret(env);
    if (!secret) {
      return redirectResponse("/?auth_error=missing_session_secret", [clearStateCookie]);
    }

    const oauthError = url.searchParams.get("error");
    if (oauthError) {
      return redirectResponse(`/?auth_error=${encodeURIComponent(oauthError)}`, [clearStateCookie]);
    }

    const code = url.searchParams.get("code");
    const stateParam = url.searchParams.get("state") || "";
    const cookies = parseCookies(request.headers.get("cookie"));
    const stateCookie = cookies[OAUTH_STATE_COOKIE_NAME];

    const expectedNonce = await verifySignedState(stateCookie, secret);
    if (!expectedNonce || !(await timingSafeEqualStrings(stateParam, expectedNonce))) {
      return redirectResponse("/?auth_error=invalid_state", [clearStateCookie]);
    }

    if (!code) {
      return redirectResponse("/?auth_error=missing_code", [clearStateCookie]);
    }

    try {
      const tokenRes = await fetchImpl("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: env.GITHUB_CLIENT_ID!.trim(),
          client_secret: env.GITHUB_CLIENT_SECRET!.trim(),
          code,
          redirect_uri: `${baseUrl}/auth/github/callback`,
        }),
      });

      if (!tokenRes.ok) {
        return redirectResponse("/?auth_error=token_exchange_failed", [clearStateCookie]);
      }

      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return redirectResponse("/?auth_error=no_access_token", [clearStateCookie]);
      }

      const userRes = await fetchImpl("https://api.github.com/user", {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${tokenData.access_token}`,
          "User-Agent": "CordNotes-Cloudflare-Worker",
        },
      });

      if (!userRes.ok) {
        return redirectResponse("/?auth_error=github_profile_failed", [clearStateCookie]);
      }

      const profile = (await userRes.json()) as GithubUserPayload;
      if (!profile || !profile.id || !profile.login) {
        return redirectResponse("/?auth_error=invalid_github_profile", [clearStateCookie]);
      }

      const whitelisted = await isGithubUserWhitelisted(env, profile.login, String(profile.id));
      if (!whitelisted) {
        return redirectResponse(
          `/?auth_error=not_whitelisted&attempted_login=${encodeURIComponent(profile.login)}`,
          [clearStateCookie],
        );
      }

      const user = await upsertGithubUser(env.DB, profile);
      const sessionToken = await createSession(env.DB, user.id);

      const sessionCookie = serializeCookie(SESSION_COOKIE_NAME, sessionToken, {
        httpOnly: true,
        sameSite: "Lax",
        secure,
        path: "/",
        maxAge: SESSION_TTL_SECONDS,
      });

      return redirectResponse("/?auth_status=signed_in", [clearStateCookie, sessionCookie]);
    } catch {
      return redirectResponse("/?auth_error=oauth_exception", [clearStateCookie]);
    }
  }

  if (url.pathname === "/auth/demo" && request.method === "POST") {
    if (String(env.ENABLE_DEMO_LOGIN || "").toLowerCase() !== "true") {
      return jsonResponse(
        { error: 'Demo login is disabled. Set ENABLE_DEMO_LOGIN="true" to enable.' },
        403,
      );
    }

    const user = await upsertGithubUser(env.DB, {
      id: "demo-user-1",
      login: "demo-github-user",
      name: "Demo User (Local)",
      avatar_url: "https://avatars.githubusercontent.com/u/9919?v=4",
    });

    const sessionToken = await createSession(env.DB, user.id);
    const sessionCookie = serializeCookie(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: "Lax",
      secure,
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });

    return jsonResponse({ ok: true }, 200, { "Set-Cookie": sessionCookie });
  }

  if (url.pathname === "/auth/logout" && request.method === "POST") {
    const cookies = parseCookies(request.headers.get("cookie"));
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (rawToken) {
      const tokenHash = await sha256Hex(rawToken);
      await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    }

    const clearSession = serializeCookie(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "Lax",
      secure,
      path: "/",
      maxAge: 0,
    });

    return jsonResponse({ ok: true }, 200, { "Set-Cookie": clearSession });
  }

  // Discord Account Connect (for already signed-in users ONLY; NOT a sign-in method)
  if (url.pathname === "/auth/discord/connect" && request.method === "GET") {
    const user = await getSessionUser(request, env);
    if (!user) {
      return redirectResponse("/?auth_error=login_required_for_discord");
    }
    if (!isDiscordOAuthConfigured(env)) {
      return redirectResponse("/?discord_error=discord_oauth_not_configured");
    }
    const secret = getSessionSecret(env);
    if (!secret) {
      return redirectResponse("/?discord_error=missing_session_secret");
    }

    const nonce = randomHex(24);
    const signedState = await signState(`${nonce}:${user.id}`, secret);
    const stateCookie = serializeCookie(DISCORD_OAUTH_STATE_COOKIE_NAME, signedState, {
      httpOnly: true,
      sameSite: "Lax",
      secure,
      path: "/",
      maxAge: OAUTH_STATE_TTL_SECONDS,
    });

    const params = new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID!.trim(),
      response_type: "code",
      redirect_uri: `${baseUrl}/auth/discord/callback`,
      scope: "identify guilds",
      state: nonce,
    });

    return redirectResponse(`https://discord.com/oauth2/authorize?${params.toString()}`, [
      stateCookie,
    ]);
  }

  if (url.pathname === "/auth/discord/callback" && request.method === "GET") {
    const clearDiscordStateCookie = serializeCookie(DISCORD_OAUTH_STATE_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "Lax",
      secure,
      path: "/",
      maxAge: 0,
    });

    const user = await getSessionUser(request, env);
    if (!user) {
      return redirectResponse("/?auth_error=login_required_for_discord", [clearDiscordStateCookie]);
    }
    if (!isDiscordOAuthConfigured(env)) {
      return redirectResponse("/?discord_error=discord_oauth_not_configured", [
        clearDiscordStateCookie,
      ]);
    }
    const secret = getSessionSecret(env);
    if (!secret) {
      return redirectResponse("/?discord_error=missing_session_secret", [clearDiscordStateCookie]);
    }

    const oauthError = url.searchParams.get("error");
    if (oauthError) {
      return redirectResponse(`/?discord_error=${encodeURIComponent(oauthError)}`, [
        clearDiscordStateCookie,
      ]);
    }

    const code = url.searchParams.get("code");
    const stateParam = url.searchParams.get("state") || "";
    const cookies = parseCookies(request.headers.get("cookie"));
    const stateCookie = cookies[DISCORD_OAUTH_STATE_COOKIE_NAME];
    const verifiedPayload = await verifySignedState(stateCookie, secret);
    const colonIdx = verifiedPayload ? verifiedPayload.indexOf(":") : -1;
    const expectedNonce = colonIdx > 0 ? verifiedPayload!.slice(0, colonIdx) : null;
    const expectedUserId = colonIdx > 0 ? verifiedPayload!.slice(colonIdx + 1) : null;

    if (
      !expectedNonce ||
      expectedUserId !== String(user.id) ||
      !(await timingSafeEqualStrings(stateParam, expectedNonce))
    ) {
      return redirectResponse("/?discord_error=invalid_state", [clearDiscordStateCookie]);
    }
    if (!code) {
      return redirectResponse("/?discord_error=missing_code", [clearDiscordStateCookie]);
    }

    try {
      const formBody = new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID!.trim(),
        client_secret: env.DISCORD_CLIENT_SECRET!.trim(),
        grant_type: "authorization_code",
        code,
        redirect_uri: `${baseUrl}/auth/discord/callback`,
      });
      const tokenRes = await fetchImpl("https://discord.com/api/v10/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formBody.toString(),
      });
      if (!tokenRes.ok) {
        return redirectResponse("/?discord_error=token_exchange_failed", [
          clearDiscordStateCookie,
        ]);
      }

      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return redirectResponse("/?discord_error=no_access_token", [clearDiscordStateCookie]);
      }

      const authHeaders = {
        Authorization: `Bearer ${tokenData.access_token}`,
        "User-Agent": "CordNotes-Cloudflare-Worker",
      };
      const [meRes, guildsRes] = await Promise.all([
        fetchImpl("https://discord.com/api/v10/users/@me", { headers: authHeaders }),
        fetchImpl("https://discord.com/api/v10/users/@me/guilds", { headers: authHeaders }),
      ]);

      if (!meRes.ok) {
        return redirectResponse("/?discord_error=discord_profile_failed", [
          clearDiscordStateCookie,
        ]);
      }

      const mePayload = (await meRes.json()) as {
        id?: string;
        username?: string;
        global_name?: string | null;
        avatar?: string | null;
      };
      if (!mePayload?.id || !mePayload?.username) {
        return redirectResponse("/?discord_error=invalid_discord_profile", [
          clearDiscordStateCookie,
        ]);
      }

      // If admin bound a specific Discord User ID to this user's whitelist entry, verify match
      const wlRow = await env.DB.prepare(
        `SELECT discord_user_id FROM whitelisted_users WHERE LOWER(github_login) = LOWER(?) LIMIT 1`,
      )
        .bind(user.login)
        .first<{ discord_user_id: string }>();
      if (
        wlRow &&
        wlRow.discord_user_id?.trim() &&
        wlRow.discord_user_id.trim() !== mePayload.id
      ) {
        return redirectResponse("/?discord_error=discord_id_mismatch", [
          clearDiscordStateCookie,
        ]);
      }

      let guilds: Array<{ id: string; name: string; iconUrl: string | null }> = [];
      if (guildsRes.ok) {
        const rawGuilds = (await guildsRes.json()) as Array<{
          id?: string;
          name?: string;
          icon?: string | null;
        }>;
        if (Array.isArray(rawGuilds)) {
          guilds = rawGuilds
            .filter((g) => g?.id && g?.name)
            .slice(0, 200)
            .map((g) => ({
              id: String(g.id),
              name: String(g.name),
              iconUrl: g.icon
                ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=64`
                : null,
            }));
        }
      }

      const avatarUrl = mePayload.avatar
        ? `https://cdn.discordapp.com/avatars/${mePayload.id}/${mePayload.avatar}.${
            mePayload.avatar.startsWith("a_") ? "gif" : "png"
          }?size=128`
        : null;

      const now = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO discord_connections (
           user_id, discord_user_id, discord_username, discord_global_name,
           discord_avatar_url, access_token, guilds_json, connected_at, updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           discord_user_id = excluded.discord_user_id,
           discord_username = excluded.discord_username,
           discord_global_name = excluded.discord_global_name,
           discord_avatar_url = excluded.discord_avatar_url,
           access_token = excluded.access_token,
           guilds_json = excluded.guilds_json,
           updated_at = excluded.updated_at`,
      )
        .bind(
          user.id,
          mePayload.id,
          mePayload.username,
          mePayload.global_name ?? null,
          avatarUrl,
          tokenData.access_token,
          JSON.stringify(guilds),
          now,
          now,
        )
        .run();

      return redirectResponse("/?discord_status=connected", [clearDiscordStateCookie]);
    } catch {
      return redirectResponse("/?discord_error=oauth_exception", [clearDiscordStateCookie]);
    }
  }

  return null;
}
