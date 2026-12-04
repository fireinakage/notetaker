import { env, SELF, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import initSql from "../migrations/0001_init.sql?raw";
import { createWorkerHandler } from "../src/index.ts";
import { normalizeDiscordUserId, parseDiscordSnowflake } from "../src/discord.ts";
import type { RuntimeEnv } from "../src/auth.ts";

function makeTestEnv(overrides: Partial<RuntimeEnv> = {}): RuntimeEnv {
  return {
    DB: env.DB,
    GITHUB_CLIENT_ID: "gh-client-id",
    GITHUB_CLIENT_SECRET: "gh-client-secret",
    SESSION_SECRET: "test-session-secret-1234567890",
    DISCORD_BOT_TOKEN: "mock-discord-bot-token",
    ENABLE_DEMO_LOGIN: "false",
    BASE_URL: "https://notes.example.com",
    ...overrides,
  };
}

function extractCookies(res: Response): Record<string, string> {
  const jar: Record<string, string> = {};
  const setCookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [];
  for (const header of setCookies) {
    const [pair] = header.split(";");
    const eq = pair.indexOf("=");
    if (eq > 0) {
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (val) jar[name] = val;
      else delete jar[name];
    }
  }
  return jar;
}

function cookieHeader(jar: Record<string, string>): string {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function applySchema() {
  const statements = initSql
    .split(";")
    .map((s) =>
      s
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter(Boolean);

  for (const stmt of statements) {
    await env.DB.prepare(stmt).run();
  }
}

async function resetTables() {
  await env.DB.prepare("DELETE FROM notes").run();
  await env.DB.prepare("DELETE FROM discord_targets").run();
  await env.DB.prepare("DELETE FROM sessions").run();
  await env.DB.prepare("DELETE FROM users").run();
}

describe("Discord Snowflake helpers", () => {
  it("normalizes mentions and validates snowflake timestamps", () => {
    expect(normalizeDiscordUserId("  <@!80351110224678912> ")).toBe("80351110224678912");
    expect(normalizeDiscordUserId("<@123456789012345678>")).toBe("123456789012345678");

    const parsed = parseDiscordSnowflake("80351110224678912");
    expect(parsed.valid).toBe(true);
    if (parsed.valid) {
      expect(parsed.id).toBe("80351110224678912");
      expect(parsed.createdAt).toBe("2015-08-10T17:26:37.529Z");
      expect(parsed.defaultAvatarUrl).toMatch(
        /^https:\/\/cdn\.discordapp\.com\/embed\/avatars\/\d\.png$/,
      );
    }

    expect(parseDiscordSnowflake("abc").valid).toBe(false);
    expect(parseDiscordSnowflake("12345").valid).toBe(false);
  });
});

describe("Workers health and auth protection via SELF", () => {
  it("serves /health and protects /api/targets via SELF", async () => {
    const healthRes = await SELF.fetch("https://example.com/health");
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true });

    const unauthRes = await SELF.fetch("https://example.com/api/targets");
    expect(unauthRes.status).toBe(401);
  });
});

describe("GitHub OAuth, D1 storage, Discord lookup, and user isolation", () => {
  let currentGithubUser: {
    id: number;
    login: string;
    name: string;
    avatar_url: string;
  };
  let worker: ReturnType<typeof createWorkerHandler>;

  beforeAll(async () => {
    await applySchema();
  });

  beforeEach(async () => {
    await resetTables();
    currentGithubUser = {
      id: 1001,
      login: "alice-dev",
      name: "Alice",
      avatar_url: "https://avatars.githubusercontent.com/u/1001?v=4",
    };

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === "https://github.com/login/oauth/access_token") {
        return new Response(JSON.stringify({ access_token: "gho_test_token" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "https://api.github.com/user") {
        return new Response(JSON.stringify(currentGithubUser), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.startsWith("https://discord.com/api/v10/users/80351110224678912")) {
        return new Response(
          JSON.stringify({
            id: "80351110224678912",
            username: "nelly",
            global_name: "Nelly Discord",
            avatar: "a_abc123",
            discriminator: "0",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected external fetch in test: ${url}`);
    };

    worker = createWorkerHandler(mockFetch);
  });

  async function runRequest(
    path: string,
    init: RequestInit = {},
    testEnv = makeTestEnv(),
  ): Promise<Response> {
    const ctx = createExecutionContext();
    const res = await worker.fetch(
      new Request(`https://notes.example.com${path}`, init),
      testEnv,
      ctx,
    );
    await waitOnExecutionContext(ctx);
    return res;
  }

  async function loginWithMockGithub(): Promise<Record<string, string>> {
    const authRes = await runRequest("/auth/github");
    expect(authRes.status).toBe(302);

    const location = new URL(authRes.headers.get("location")!);
    expect(location.origin).toBe("https://github.com");
    const state = location.searchParams.get("state");
    expect(state).toBeTruthy();

    const jar = extractCookies(authRes);
    const cbRes = await runRequest(
      `/auth/github/callback?code=mock-code&state=${encodeURIComponent(state!)}`,
      { headers: { Cookie: cookieHeader(jar) } },
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe("/");

    const cbCookies = extractCookies(cbRes);
    Object.assign(jar, cbCookies);
    expect(jar.cordnotes_session).toBeTruthy();
    return jar;
  }

  it("rejects OAuth callback with mismatched CSRF state", async () => {
    const authRes = await runRequest("/auth/github");
    const jar = extractCookies(authRes);

    const cbRes = await runRequest("/auth/github/callback?code=mock-code&state=wrong-state", {
      headers: { Cookie: cookieHeader(jar) },
    });
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe("/?auth_error=invalid_state");
  });

  it("supports GitHub OAuth, Discord lookup, notes CRUD, search, export, and user isolation", async () => {
    const aliceJar = await loginWithMockGithub();

    const meRes = await runRequest("/api/me", {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    const meData = (await meRes.json()) as {
      authenticated: boolean;
      user: { login: string };
    };
    expect(meData.authenticated).toBe(true);
    expect(meData.user.login).toBe("alice-dev");

    // Add Discord user target
    const addTargetRes = await runRequest("/api/targets", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({
        discordUserId: "<@!80351110224678912>",
        alias: "Raid Leader",
        tags: ["mod", "valorant"],
        initialNote: "Met in community server.",
      }),
    });
    expect(addTargetRes.status).toBe(201);
    const addTargetData = (await addTargetRes.json()) as {
      target: {
        id: number;
        discordUserId: string;
        discordUsername: string;
        discordGlobalName: string;
        discordAvatarUrl: string;
      };
    };
    expect(addTargetData.target.discordUserId).toBe("80351110224678912");
    expect(addTargetData.target.discordUsername).toBe("nelly");
    expect(addTargetData.target.discordGlobalName).toBe("Nelly Discord");
    expect(addTargetData.target.discordAvatarUrl).toMatch(/\.gif\?size=256$/);

    const targetId = addTargetData.target.id;

    // Add second note
    const addNoteRes = await runRequest(`/api/targets/${targetId}/notes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ content: "Prefers UTC evenings", pinned: true }),
    });
    expect(addNoteRes.status).toBe(201);
    const { note: secondNote } = (await addNoteRes.json()) as { note: { id: number } };

    // Edit note
    const editNoteRes = await runRequest(`/api/notes/${secondNote.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ content: "Prefers UTC evenings (updated)" }),
    });
    expect(editNoteRes.status).toBe(200);
    const edited = (await editNoteRes.json()) as { note: { content: string } };
    expect(edited.note.content).toBe("Prefers UTC evenings (updated)");

    // Search by note text
    const searchRes = await runRequest("/api/targets?q=updated", {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    const searchData = (await searchRes.json()) as { targets: Array<{ id: number }> };
    expect(searchData.targets).toHaveLength(1);
    expect(searchData.targets[0].id).toBe(targetId);

    // Export JSON
    const exportRes = await runRequest("/api/export", {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(exportRes.status).toBe(200);
    const exportData = (await exportRes.json()) as {
      githubUser: string;
      users: Array<{ notes: unknown[] }>;
    };
    expect(exportData.githubUser).toBe("alice-dev");
    expect(exportData.users[0].notes).toHaveLength(2);

    // Second GitHub user (Bob) must NOT access Alice's data
    currentGithubUser = {
      id: 2002,
      login: "bob-dev",
      name: "Bob",
      avatar_url: "https://avatars.githubusercontent.com/u/2002?v=4",
    };
    const bobJar = await loginWithMockGithub();

    const bobTargetsRes = await runRequest("/api/targets", {
      headers: { Cookie: cookieHeader(bobJar) },
    });
    const bobTargetsData = (await bobTargetsRes.json()) as { targets: unknown[] };
    expect(bobTargetsData.targets).toHaveLength(0);

    const bobGetAliceTarget = await runRequest(`/api/targets/${targetId}`, {
      headers: { Cookie: cookieHeader(bobJar) },
    });
    expect(bobGetAliceTarget.status).toBe(404);

    const bobDeleteAliceNote = await runRequest(`/api/notes/${secondNote.id}`, {
      method: "DELETE",
      headers: { Cookie: cookieHeader(bobJar) },
    });
    expect(bobDeleteAliceNote.status).toBe(404);

    // Logout Alice
    const logoutRes = await runRequest("/auth/logout", {
      method: "POST",
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(logoutRes.status).toBe(200);

    const afterLogoutMe = await runRequest("/api/me", {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(((await afterLogoutMe.json()) as { authenticated: boolean }).authenticated).toBe(false);
  });
});
