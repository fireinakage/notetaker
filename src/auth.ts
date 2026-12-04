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
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  DISCORD_BOT_TOKEN?: string;
  ENABLE_DEMO_LOGIN?: string;
  BASE_URL?: string;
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

      const user = await upsertGithubUser(env.DB, profile);
      const sessionToken = await createSession(env.DB, user.id);

      const sessionCookie = serializeCookie(SESSION_COOKIE_NAME, sessionToken, {
        httpOnly: true,
        sameSite: "Lax",
        secure,
        path: "/",
        maxAge: SESSION_TTL_SECONDS,
      });

      return redirectResponse("/", [clearStateCookie, sessionCookie]);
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

  return null;
}
