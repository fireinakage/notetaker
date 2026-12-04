const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { initDatabase } = require('../src/db');
const { createApp } = require('../src/app');
const { parseDiscordSnowflake, normalizeDiscordUserId } = require('../src/discord');

async function startTestServer({ env = {}, fetchImpl = fetch } = {}) {
  const config = loadConfig({
    PORT: '0',
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: 'test-session-secret-1234567890',
    GITHUB_CLIENT_ID: 'gh-client-id',
    GITHUB_CLIENT_SECRET: 'gh-client-secret',
    DB_PATH: ':memory:',
    ...env,
  });

  const db = initDatabase(':memory:');
  const app = createApp({ db, config, fetchImpl });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    db,
    config,
    baseUrl,
    async close() {
      await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
      db.close();
    },
  };
}

function extractCookies(res) {
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [];
  const jar = {};
  for (const header of setCookies) {
    const [pair] = header.split(';');
    const eq = pair.indexOf('=');
    if (eq > 0) {
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (val) jar[name] = val;
      else delete jar[name];
    }
  }
  return jar;
}

function cookieHeader(jar) {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function loginWithMockGithub(baseUrl) {
  const authRes = await fetch(`${baseUrl}/auth/github`, { redirect: 'manual' });
  assert.equal(authRes.status, 302);

  const location = new URL(authRes.headers.get('location'));
  assert.equal(location.origin, 'https://github.com');
  const state = location.searchParams.get('state');
  assert.ok(state);

  const jar = extractCookies(authRes);
  const cbRes = await fetch(`${baseUrl}/auth/github/callback?code=mock-code&state=${encodeURIComponent(state)}`, {
    redirect: 'manual',
    headers: { Cookie: cookieHeader(jar) },
  });
  assert.equal(cbRes.status, 302);
  assert.equal(cbRes.headers.get('location'), '/');

  const cbCookies = extractCookies(cbRes);
  Object.assign(jar, cbCookies);
  assert.ok(jar.cordnotes_session);
  return jar;
}

describe('Discord Snowflake helpers', () => {
  it('normalizes mentions and validates snowflakes', () => {
    assert.equal(normalizeDiscordUserId('  <@!80351110224678912> '), '80351110224678912');
    assert.equal(normalizeDiscordUserId('<@123456789012345678>'), '123456789012345678');

    const parsed = parseDiscordSnowflake('80351110224678912');
    assert.equal(parsed.valid, true);
    assert.equal(parsed.id, '80351110224678912');
    assert.equal(parsed.createdAt, '2015-08-10T17:26:37.529Z');
    assert.match(parsed.defaultAvatarUrl, /^https:\/\/cdn\.discordapp\.com\/embed\/avatars\/\d\.png$/);

    assert.equal(parseDiscordSnowflake('abc').valid, false);
    assert.equal(parseDiscordSnowflake('12345').valid, false);
  });
});

describe('CordNotes HTTP API & GitHub OAuth', () => {
  let ctx;
  let currentGithubUser;

  beforeEach(async () => {
    currentGithubUser = {
      id: 1001,
      login: 'alice-dev',
      name: 'Alice',
      avatar_url: 'https://avatars.githubusercontent.com/u/1001?v=4',
    };

    const mockFetch = async (url) => {
      if (url === 'https://github.com/login/oauth/access_token') {
        return new Response(JSON.stringify({ access_token: 'gho_test_token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://api.github.com/user') {
        return new Response(JSON.stringify(currentGithubUser), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (String(url).startsWith('https://discord.com/api/v10/users/80351110224678912')) {
        return new Response(
          JSON.stringify({
            id: '80351110224678912',
            username: 'nelly',
            global_name: 'Nelly Discord',
            avatar: 'a_abc123',
            discriminator: '0',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected external fetch in test: ${url}`);
    };

    ctx = await startTestServer({
      env: { DISCORD_BOT_TOKEN: 'mock-discord-bot-token' },
      fetchImpl: mockFetch,
    });
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('rejects unauthenticated requests to protected endpoints', async () => {
    const meRes = await fetch(`${ctx.baseUrl}/api/me`);
    assert.equal(meRes.status, 200);
    const me = await meRes.json();
    assert.equal(me.authenticated, false);

    const targetsRes = await fetch(`${ctx.baseUrl}/api/targets`);
    assert.equal(targetsRes.status, 401);

    const createRes = await fetch(`${ctx.baseUrl}/api/targets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ discordUserId: '80351110224678912' }),
    });
    assert.equal(createRes.status, 401);
  });

  it('blocks GitHub OAuth callback with mismatched CSRF state', async () => {
    const authRes = await fetch(`${ctx.baseUrl}/auth/github`, { redirect: 'manual' });
    const jar = extractCookies(authRes);

    const cbRes = await fetch(`${ctx.baseUrl}/auth/github/callback?code=mock-code&state=wrong-state`, {
      redirect: 'manual',
      headers: { Cookie: cookieHeader(jar) },
    });
    assert.equal(cbRes.status, 302);
    assert.equal(cbRes.headers.get('location'), '/?auth_error=invalid_state');
  });

  it('supports GitHub login, Discord User ID lookup, notes CRUD, search, export, and user isolation', async () => {
    const aliceJar = await loginWithMockGithub(ctx.baseUrl);

    const meRes = await fetch(`${ctx.baseUrl}/api/me`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    const meData = await meRes.json();
    assert.equal(meData.authenticated, true);
    assert.equal(meData.user.login, 'alice-dev');

    // Add Discord user by ID (with mention format to test normalization)
    const addTargetRes = await fetch(`${ctx.baseUrl}/api/targets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({
        discordUserId: '<@!80351110224678912>',
        alias: 'Raid Leader',
        tags: ['mod', 'valorant'],
        initialNote: 'Met in community server.',
      }),
    });
    assert.equal(addTargetRes.status, 201);
    const addTargetData = await addTargetRes.json();
    assert.equal(addTargetData.target.discordUserId, '80351110224678912');
    assert.equal(addTargetData.target.discordUsername, 'nelly');
    assert.equal(addTargetData.target.discordGlobalName, 'Nelly Discord');
    assert.match(addTargetData.target.discordAvatarUrl, /\.gif\?size=256$/);

    const targetId = addTargetData.target.id;

    // Add a second pinned note
    const addNoteRes = await fetch(`${ctx.baseUrl}/api/targets/${targetId}/notes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ content: 'Prefers UTC evenings', pinned: true }),
    });
    assert.equal(addNoteRes.status, 201);
    const { note: secondNote } = await addNoteRes.json();

    // Edit note
    const editNoteRes = await fetch(`${ctx.baseUrl}/api/notes/${secondNote.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ content: 'Prefers UTC evenings (updated)' }),
    });
    assert.equal(editNoteRes.status, 200);
    const edited = await editNoteRes.json();
    assert.equal(edited.note.content, 'Prefers UTC evenings (updated)');

    // Search by note text
    const searchRes = await fetch(`${ctx.baseUrl}/api/targets?q=updated`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    const searchData = await searchRes.json();
    assert.equal(searchData.targets.length, 1);
    assert.equal(searchData.targets[0].id, targetId);

    // Export JSON
    const exportRes = await fetch(`${ctx.baseUrl}/api/export`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    assert.equal(exportRes.status, 200);
    const exportData = await exportRes.json();
    assert.equal(exportData.githubUser, 'alice-dev');
    assert.equal(exportData.users[0].notes.length, 2);

    // Second GitHub user (Bob) must NOT see or modify Alice's target/notes
    currentGithubUser = {
      id: 2002,
      login: 'bob-dev',
      name: 'Bob',
      avatar_url: 'https://avatars.githubusercontent.com/u/2002?v=4',
    };
    const bobJar = await loginWithMockGithub(ctx.baseUrl);

    const bobTargetsRes = await fetch(`${ctx.baseUrl}/api/targets`, {
      headers: { Cookie: cookieHeader(bobJar) },
    });
    const bobTargetsData = await bobTargetsRes.json();
    assert.equal(bobTargetsData.targets.length, 0);

    const bobGetAliceTarget = await fetch(`${ctx.baseUrl}/api/targets/${targetId}`, {
      headers: { Cookie: cookieHeader(bobJar) },
    });
    assert.equal(bobGetAliceTarget.status, 404);

    const bobDeleteAliceNote = await fetch(`${ctx.baseUrl}/api/notes/${secondNote.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader(bobJar) },
    });
    assert.equal(bobDeleteAliceNote.status, 404);

    // Logout Alice
    const logoutRes = await fetch(`${ctx.baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutMe = await fetch(`${ctx.baseUrl}/api/me`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    assert.equal((await afterLogoutMe.json()).authenticated, false);
  });
});
