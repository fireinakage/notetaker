import { env, SELF, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import initSql from "../migrations/0001_init.sql?raw";
import profileAndNoteOrgSql from "../migrations/0002_profile_and_note_org.sql?raw";
import richNotesAndArchiveSql from "../migrations/0003_rich_notes_and_archive.sql?raw";
import foldersAndCategoriesSql from "../migrations/0004_folders_and_categories.sql?raw";
import noteAttachmentsSql from "../migrations/0005_note_attachments.sql?raw";
import noteTemplatesSql from "../migrations/0006_note_templates.sql?raw";
import profileHistorySql from "../migrations/0007_profile_history.sql?raw";
import noteRevisionsSql from "../migrations/0008_note_revisions.sql?raw";
import whitelistSql from "../migrations/0009_whitelist.sql?raw";
import discordConnSql from "../migrations/0010_discord_connections.sql?raw";
import { createWorkerHandler } from "../src/index.ts";
import { normalizeDiscordUserId, parseDiscordSnowflake } from "../src/discord.ts";
import { sanitizeNoteHtml } from "../src/sanitize.ts";
import type { RuntimeEnv } from "../src/auth.ts";

function makeTestEnv(overrides: Partial<RuntimeEnv> = {}): RuntimeEnv {
  return {
    DB: env.DB,
    FILES: env.FILES,
    GITHUB_CLIENT_ID: "gh-client-id",
    GITHUB_CLIENT_SECRET: "gh-client-secret",
    SESSION_SECRET: "test-session-secret-1234567890",
    DISCORD_BOT_TOKEN: "mock-discord-bot-token",
    DISCORD_CLIENT_ID: "discord-oauth-client",
    DISCORD_CLIENT_SECRET: "discord-oauth-secret",
    ENABLE_DEMO_LOGIN: "false",
    ALLOWED_GITHUB_USERS: "alice-dev,bob-dev",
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

async function runSqlStatements(sql: string) {
  const statements = sql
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

async function applySchema() {
  await runSqlStatements(initSql);
  await runSqlStatements(profileAndNoteOrgSql);
  await runSqlStatements(richNotesAndArchiveSql);
  await runSqlStatements(foldersAndCategoriesSql);
  await runSqlStatements(noteAttachmentsSql);
  await runSqlStatements(noteTemplatesSql);
  await runSqlStatements(profileHistorySql);
  await runSqlStatements(noteRevisionsSql);
  await runSqlStatements(whitelistSql);
  await runSqlStatements(discordConnSql);
}

async function resetTables() {
  await env.DB.prepare("DELETE FROM discord_connections").run();
  await env.DB.prepare("DELETE FROM whitelisted_users").run();
  await env.DB.prepare("DELETE FROM note_revisions").run();
  await env.DB.prepare("DELETE FROM discord_profile_history").run();
  await env.DB.prepare("DELETE FROM note_attachments").run();
  await env.DB.prepare("DELETE FROM notes").run();
  await env.DB.prepare("DELETE FROM discord_targets").run();
  await env.DB.prepare("DELETE FROM user_folders").run();
  await env.DB.prepare("DELETE FROM note_categories").run();
  await env.DB.prepare("DELETE FROM note_templates").run();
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

  it("sanitizes rich-text HTML while preserving safe formatting and stripping XSS", () => {
    const clean = sanitizeNoteHtml(
      '<p><b>Bold</b> <u>Under</u> <font color="#ff6b6b">Red</font> <a href="https://example.com" onclick="alert(1)">Link</a><script>alert(1)</script><a href="javascript:alert(2)">Bad</a></p>',
    );
    expect(clean).toContain("<b>Bold</b>");
    expect(clean).toContain("<u>Under</u>");
    expect(clean).toContain('<span style="color: #ff6b6b">Red</span>');
    expect(clean).toContain('<a href="https://example.com/" target="_blank" rel="noopener noreferrer">Link</a>');
    expect(clean).not.toContain("script");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("javascript:");

    const checklistAndCode = sanitizeNoteHtml(
      '<ul data-checklist="true"><li data-checked="true" onclick="evil()">Done</li><li data-checked="bad">Item</li></ul><pre><code>const x = 1;</code></pre><blockquote>Quote</blockquote>',
    );
    expect(checklistAndCode).toContain('<ul data-checklist="true">');
    expect(checklistAndCode).toContain('<li data-checked="true">Done</li>');
    expect(checklistAndCode).not.toContain('data-checked="bad"');
    expect(checklistAndCode).toContain("<pre><code>const x = 1;</code></pre>");
    expect(checklistAndCode).toContain("<blockquote>Quote</blockquote>");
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
  let currentDiscordProfile: {
    id: string;
    username: string;
    global_name: string | null;
    avatar: string | null;
    banner: string | null;
    accent_color: number | null;
    discriminator: string;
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
    currentDiscordProfile = {
      id: "80351110224678912",
      username: "nelly",
      global_name: "Nelly Discord",
      avatar: "a_abc123",
      banner: "b_banner1",
      accent_color: 0x5865f2,
      discriminator: "0",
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
        return new Response(JSON.stringify(currentDiscordProfile), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.startsWith("https://discord.com/api/v10/users/123456789012345678")) {
        return new Response(
          JSON.stringify({
            id: "123456789012345678",
            username: "alt_account",
            global_name: "Alt Account",
            avatar: null,
            banner: null,
            accent_color: null,
            discriminator: "0",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "https://discord.com/api/v10/oauth2/token") {
        return new Response(JSON.stringify({ access_token: "discord_user_access_tok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "https://discord.com/api/v10/users/@me") {
        return new Response(
          JSON.stringify({
            id: "555555555555555555",
            username: "connected_owner",
            global_name: "Connected Owner",
            avatar: "av123",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "https://discord.com/api/v10/users/@me/guilds") {
        return new Response(
          JSON.stringify([
            { id: "9001", name: "Art & Trades", icon: "ic1" },
            { id: "9002", name: "Private Lounge", icon: null },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "https://discord.com/api/v10/guilds/9001/members/80351110224678912") {
        return new Response(JSON.stringify({ nick: "Nelly (Mod)" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "https://discord.com/api/v10/guilds/9002/members/80351110224678912") {
        return new Response(JSON.stringify({ message: "Unknown Member" }), { status: 404 });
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
    expect(cbRes.headers.get("location")).toBe("/?auth_status=signed_in");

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
        discordBannerUrl: string;
        discordAccentColor: string;
      };
    };
    expect(addTargetData.target.discordUserId).toBe("80351110224678912");
    expect(addTargetData.target.discordUsername).toBe("nelly");
    expect(addTargetData.target.discordGlobalName).toBe("Nelly Discord");
    expect(addTargetData.target.discordAvatarUrl).toMatch(/\.gif\?size=256$/);
    expect(addTargetData.target.discordBannerUrl).toBe(
      "https://cdn.discordapp.com/banners/80351110224678912/b_banner1.png?size=600",
    );
    expect(addTargetData.target.discordAccentColor).toBe("#5865f2");

    const targetId = addTargetData.target.id;

    // Update bio and pronouns and ensure refresh preserves them
    const patchProfileRes = await runRequest(`/api/targets/${targetId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({
        discordPronouns: "they/them",
        discordBio: "Community organizer and builder",
      }),
    });
    expect(patchProfileRes.status).toBe(200);
    const patchedProfile = (await patchProfileRes.json()) as {
      target: { discordPronouns: string; discordBio: string };
    };
    expect(patchedProfile.target.discordPronouns).toBe("they/them");
    expect(patchedProfile.target.discordBio).toBe("Community organizer and builder");

    const refreshRes = await runRequest(`/api/targets/${targetId}/refresh`, {
      method: "POST",
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(refreshRes.status).toBe(200);
    const refreshedProfile = (await refreshRes.json()) as {
      target: { discordPronouns: string; discordBio: string };
    };
    expect(refreshedProfile.target.discordPronouns).toBe("they/them");
    expect(refreshedProfile.target.discordBio).toBe("Community organizer and builder");

    // Add second note with category and rich formatting
    const addNoteRes = await runRequest(`/api/targets/${targetId}/notes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({
        content: "Prefers UTC evenings",
        contentHtml: '<p><b>Prefers</b> <i>UTC</i> <span style="color: #51cf66">evenings</span></p>',
        category: "Schedule",
        pinned: true,
      }),
    });
    expect(addNoteRes.status).toBe(201);
    const { note: secondNote } = (await addNoteRes.json()) as {
      note: { id: number; category: string; contentHtml: string; archived: boolean };
    };
    expect(secondNote.category).toBe("Schedule");
    expect(secondNote.contentHtml).toContain("<b>Prefers</b>");
    expect(secondNote.archived).toBe(false);

    // Edit note
    const editNoteRes = await runRequest(`/api/notes/${secondNote.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({
        content: "Prefers UTC evenings (updated)",
        contentHtml: "<p><s>Prefers</s> <u>UTC</u> evenings (updated)</p>",
        category: "VC / Chat",
      }),
    });
    expect(editNoteRes.status).toBe(200);
    const edited = (await editNoteRes.json()) as {
      note: { content: string; contentHtml: string; category: string };
    };
    expect(edited.note.content).toBe("Prefers UTC evenings (updated)");
    expect(edited.note.contentHtml).toContain("<u>UTC</u>");
    expect(edited.note.category).toBe("VC / Chat");

    // Archive and unarchive note
    const archiveRes = await runRequest(`/api/notes/${secondNote.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ archived: true }),
    });
    expect(archiveRes.status).toBe(200);
    const archivedData = (await archiveRes.json()) as {
      note: { archived: boolean; pinned: boolean };
    };
    expect(archivedData.note.archived).toBe(true);
    expect(archivedData.note.pinned).toBe(false);

    const afterArchiveTargetRes = await runRequest(`/api/targets/${targetId}`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    const afterArchiveTarget = (await afterArchiveTargetRes.json()) as {
      target: { noteCount: number };
      notes: Array<{ id: number; archived: boolean }>;
    };
    expect(afterArchiveTarget.target.noteCount).toBe(1);
    expect(afterArchiveTarget.notes).toHaveLength(2);

    const unarchiveRes = await runRequest(`/api/notes/${secondNote.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ archived: false }),
    });
    expect(unarchiveRes.status).toBe(200);
    const unarchivedData = (await unarchiveRes.json()) as { note: { archived: boolean } };
    expect(unarchivedData.note.archived).toBe(false);

    // Folders CRUD & target assignment
    const createFolderRes = await runRequest("/api/folders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ name: "Raid Team", color: "#51cf66" }),
    });
    expect(createFolderRes.status).toBe(201);
    const { folder } = (await createFolderRes.json()) as {
      folder: { id: number; name: string; color: string };
    };
    expect(folder.name).toBe("Raid Team");
    expect(folder.color).toBe("#51cf66");

    const assignFolderRes = await runRequest(`/api/targets/${targetId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ folderId: folder.id }),
    });
    expect(assignFolderRes.status).toBe(200);
    const assigned = (await assignFolderRes.json()) as {
      target: { folderId: number; folderName: string; folderColor: string };
    };
    expect(assigned.target.folderId).toBe(folder.id);
    expect(assigned.target.folderName).toBe("Raid Team");
    expect(assigned.target.folderColor).toBe("#51cf66");

    const filterFolderRes = await runRequest(`/api/targets?folder=${folder.id}`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(((await filterFolderRes.json()) as { targets: unknown[] }).targets).toHaveLength(1);

    const filterNoneRes = await runRequest("/api/targets?folder=none", {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(((await filterNoneRes.json()) as { targets: unknown[] }).targets).toHaveLength(0);

    // Colored Note Categories CRUD & rename propagation
    const catsRes = await runRequest("/api/categories", {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(catsRes.status).toBe(200);
    const catsData = (await catsRes.json()) as { categories: Array<{ id: number; name: string }> };
    expect(catsData.categories.length).toBeGreaterThanOrEqual(6);

    const createCatRes = await runRequest("/api/categories", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ name: "VIP Info", color: "#ff6b6b" }),
    });
    expect(createCatRes.status).toBe(201);
    const { category: vipCat } = (await createCatRes.json()) as {
      category: { id: number; name: string; color: string };
    };
    expect(vipCat.color).toBe("#ff6b6b");

    await runRequest(`/api/notes/${secondNote.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ category: "VIP Info" }),
    });

    const renameCatRes = await runRequest(`/api/categories/${vipCat.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({ name: "Priority Info", color: "#ffa94d" }),
    });
    expect(renameCatRes.status).toBe(200);

    const afterRenameTarget = (await (
      await runRequest(`/api/targets/${targetId}`, {
        headers: { Cookie: cookieHeader(aliceJar) },
      })
    ).json()) as { notes: Array<{ id: number; category: string }> };
    const renamedNote = afterRenameTarget.notes.find((n) => n.id === secondNote.id);
    expect(renamedNote?.category).toBe("Priority Info");

    // Upload image attachment to note, preview inline, download, and verify user isolation
    const form = new FormData();
    form.append("file", new File([new Uint8Array([137, 80, 78, 71])], "avatar.png", { type: "image/png" }));
    const uploadRes = await runRequest(`/api/notes/${secondNote.id}/attachments`, {
      method: "POST",
      headers: { Cookie: cookieHeader(aliceJar) },
      body: form,
    });
    expect(uploadRes.status).toBe(201);
    const uploadData = (await uploadRes.json()) as {
      attachments: Array<{ id: number; filename: string; isImage: boolean; url: string; downloadUrl: string }>;
    };
    expect(uploadData.attachments).toHaveLength(1);
    const att = uploadData.attachments[0];
    expect(att.filename).toBe("avatar.png");
    expect(att.isImage).toBe(true);

    const inlineRes = await runRequest(att.url, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(inlineRes.status).toBe(200);
    expect(inlineRes.headers.get("content-disposition")).toContain("inline;");

    const downloadRes = await runRequest(att.downloadUrl, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get("content-disposition")).toContain("attachment;");
    await downloadRes.arrayBuffer();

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
      folders: unknown[];
      categories: unknown[];
      templates: unknown[];
      users: Array<{ notes: unknown[] }>;
    };
    expect(exportData.githubUser).toBe("alice-dev");
    expect(exportData.users[0].notes).toHaveLength(2);
    expect(exportData.templates.length).toBeGreaterThanOrEqual(3);

    // Templates CRUD
    const createTplRes = await runRequest("/api/templates", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(aliceJar),
      },
      body: JSON.stringify({
        name: "Callout",
        category: "Context",
        content: "Topic:\nFollow-up:",
      }),
    });
    expect(createTplRes.status).toBe(201);

    // Activity search feed
    const activityRes = await runRequest("/api/activity?q=updated", {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(activityRes.status).toBe(200);
    const activityData = (await activityRes.json()) as {
      items: Array<{ content: string; target: { discordUserId: string } }>;
    };
    expect(activityData.items).toHaveLength(1);
    expect(activityData.items[0].target.discordUserId).toBe("80351110224678912");

    // Batch refresh-all Discord profiles records change history when profile values change
    currentDiscordProfile = {
      ...currentDiscordProfile,
      username: "nelly_v2",
      global_name: "Nelly Updated",
      avatar: "a_xyz789",
      banner: "b_banner2",
    };

    const refreshAllRes = await runRequest("/api/targets/refresh-all", {
      method: "POST",
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(refreshAllRes.status).toBe(200);
    const refreshAllData = (await refreshAllRes.json()) as {
      updatedCount: number;
      changedCount: number;
    };
    expect(refreshAllData.updatedCount).toBe(1);
    expect(refreshAllData.changedCount).toBe(1);

    const detailAfterRefreshRes = await runRequest(`/api/targets/${targetId}`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(detailAfterRefreshRes.status).toBe(200);
    const detailAfterRefresh = (await detailAfterRefreshRes.json()) as {
      history: Array<{ field: string; oldValue: string | null; newValue: string | null }>;
    };
    const fieldsLogged = detailAfterRefresh.history.map((h) => h.field).sort();
    expect(fieldsLogged).toEqual(["avatar", "banner", "global_name", "username"]);
    const usernameChange = detailAfterRefresh.history.find((h) => h.field === "username");
    expect(usernameChange?.oldValue).toBe("nelly");
    expect(usernameChange?.newValue).toBe("nelly_v2");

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

    // Bob can import Alice's exported backup into Bob's own isolated account
    const bobImportRes = await runRequest("/api/import", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(bobJar),
      },
      body: JSON.stringify(exportData),
    });
    expect(bobImportRes.status).toBe(200);
    const bobImportData = (await bobImportRes.json()) as {
      importedTargets: number;
      importedNotes: number;
    };
    expect(bobImportData.importedTargets).toBe(1);
    expect(bobImportData.importedNotes).toBe(2);

    // Re-importing the exact same backup is idempotent (no duplicate notes)
    const bobReimportRes = await runRequest("/api/import", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader(bobJar),
      },
      body: JSON.stringify(exportData),
    });
    expect(bobReimportRes.status).toBe(200);
    expect(((await bobReimportRes.json()) as { importedNotes: number }).importedNotes).toBe(0);

    const bobGetAliceTarget = await runRequest(`/api/targets/${targetId}`, {
      headers: { Cookie: cookieHeader(bobJar) },
    });
    expect(bobGetAliceTarget.status).toBe(404);

    const bobDeleteAliceNote = await runRequest(`/api/notes/${secondNote.id}`, {
      method: "DELETE",
      headers: { Cookie: cookieHeader(bobJar) },
    });
    expect(bobDeleteAliceNote.status).toBe(404);

    const bobGetAliceAttachment = await runRequest(att.url, {
      headers: { Cookie: cookieHeader(bobJar) },
    });
    expect(bobGetAliceAttachment.status).toBe(404);

    // Delete attachment cleanly as Alice
    const aliceDelAttRes = await runRequest(`/api/attachments/${att.id}`, {
      method: "DELETE",
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(aliceDelAttRes.status).toBe(200);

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

  it("supports note revision history, restore, and merging tracked users", async () => {
    const aliceJar = await loginWithMockGithub();

    const t1Res = await runRequest("/api/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeader(aliceJar) },
      body: JSON.stringify({ discordUserId: "80351110224678912" }),
    });
    const { target: primary } = (await t1Res.json()) as { target: { id: number } };

    const t2Res = await runRequest("/api/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeader(aliceJar) },
      body: JSON.stringify({ discordUserId: "123456789012345678" }),
    });
    const { target: secondary } = (await t2Res.json()) as { target: { id: number } };

    // Create note on primary, edit it -> revision saved -> restore
    const n1Res = await runRequest(`/api/targets/${primary.id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeader(aliceJar) },
      body: JSON.stringify({ content: "Initial version", category: "General" }),
    });
    const { note } = (await n1Res.json()) as { note: { id: number } };

    const patchRes = await runRequest(`/api/notes/${note.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieHeader(aliceJar) },
      body: JSON.stringify({ content: "Edited version", category: "Trades" }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { note: { revisionCount: number; content: string } };
    expect(patched.note.revisionCount).toBe(1);
    expect(patched.note.content).toBe("Edited version");

    const revsRes = await runRequest(`/api/notes/${note.id}/revisions`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(revsRes.status).toBe(200);
    const revsData = (await revsRes.json()) as {
      revisions: Array<{ id: number; content: string; category: string }>;
    };
    expect(revsData.revisions).toHaveLength(1);
    expect(revsData.revisions[0].content).toBe("Initial version");
    expect(revsData.revisions[0].category).toBe("General");

    const restoreRes = await runRequest(
      `/api/notes/${note.id}/revisions/${revsData.revisions[0].id}/restore`,
      { method: "POST", headers: { Cookie: cookieHeader(aliceJar) } },
    );
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()) as {
      note: { content: string; category: string; revisionCount: number };
    };
    expect(restored.note.content).toBe("Initial version");
    expect(restored.note.category).toBe("General");
    expect(restored.note.revisionCount).toBe(2);

    // Checklist skipRevision does not add noise revisions
    await runRequest(`/api/notes/${note.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieHeader(aliceJar) },
      body: JSON.stringify({
        contentHtml: '<ul data-checklist="true"><li data-checked="true">Task</li></ul>',
        skipRevision: true,
      }),
    });
    const revsAfterSkip = (await (
      await runRequest(`/api/notes/${note.id}/revisions`, {
        headers: { Cookie: cookieHeader(aliceJar) },
      })
    ).json()) as { revisions: unknown[] };
    expect(revsAfterSkip.revisions).toHaveLength(2);

    // Add a note to secondary target, then merge secondary -> primary
    await runRequest(`/api/targets/${secondary.id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeader(aliceJar) },
      body: JSON.stringify({ content: "Secondary alt note" }),
    });

    const mergeRes = await runRequest(`/api/targets/${primary.id}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeader(aliceJar) },
      body: JSON.stringify({ sourceTargetId: secondary.id }),
    });
    expect(mergeRes.status).toBe(200);
    const mergeData = (await mergeRes.json()) as { movedNotes: number; target: { noteCount: number } };
    expect(mergeData.movedNotes).toBe(1);
    expect(mergeData.target.noteCount).toBe(2);

    const secondaryCheck = await runRequest(`/api/targets/${secondary.id}`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(secondaryCheck.status).toBe(404);
  });

  it("enforces whitelist-only login and allows admin to grant/revoke whitelist access", async () => {
    const emptyEnv = makeTestEnv({ ALLOWED_GITHUB_USERS: "alice-dev" });
    await env.DB.prepare(
      `INSERT INTO whitelisted_users (github_login, note, added_by, created_at)
       VALUES ('alice-dev', 'Owner', 'seed', '2026-01-01T00:00:00.000Z')`,
    ).run();

    // Non-whitelisted user charlie-outsider must be blocked at OAuth callback
    currentGithubUser = {
      id: 3003,
      login: "charlie-outsider",
      name: "Charlie",
      avatar_url: "https://avatars.githubusercontent.com/u/3003?v=4",
    };

    const outsiderAuth = await runRequest("/auth/github", {}, emptyEnv);
    const outsiderJar = extractCookies(outsiderAuth);
    const outsiderState = new URL(outsiderAuth.headers.get("location")!).searchParams.get("state")!;
    const outsiderCb = await runRequest(
      `/auth/github/callback?code=mock-code&state=${encodeURIComponent(outsiderState)}`,
      { headers: { Cookie: cookieHeader(outsiderJar) } },
      emptyEnv,
    );
    expect(outsiderCb.status).toBe(302);
    expect(outsiderCb.headers.get("location")).toBe(
      "/?auth_error=not_whitelisted&attempted_login=charlie-outsider",
    );
    expect(extractCookies(outsiderCb).cordnotes_session).toBeUndefined();

    // Owner (alice-dev) signs in and whitelists charlie-outsider via API
    currentGithubUser = {
      id: 1001,
      login: "alice-dev",
      name: "Alice",
      avatar_url: "https://avatars.githubusercontent.com/u/1001?v=4",
    };
    const aliceJar = await loginWithMockGithub();

    const addRes = await runRequest(
      "/api/whitelist",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieHeader(aliceJar) },
        body: JSON.stringify({ githubLogin: "@charlie-outsider", note: "Friend" }),
      },
      emptyEnv,
    );
    expect(addRes.status).toBe(201);
    const { entry } = (await addRes.json()) as {
      entry: { id: number; githubLogin: string };
    };
    expect(entry.githubLogin).toBe("charlie-outsider");

    // Now charlie-outsider can sign in, but cannot manage whitelist (403)
    currentGithubUser = {
      id: 3003,
      login: "charlie-outsider",
      name: "Charlie",
      avatar_url: "https://avatars.githubusercontent.com/u/3003?v=4",
    };
    const charlieAuth = await runRequest("/auth/github", {}, emptyEnv);
    const charlieJar = extractCookies(charlieAuth);
    const charlieState = new URL(charlieAuth.headers.get("location")!).searchParams.get("state")!;
    const charlieCb = await runRequest(
      `/auth/github/callback?code=mock-code&state=${encodeURIComponent(charlieState)}`,
      { headers: { Cookie: cookieHeader(charlieJar) } },
      emptyEnv,
    );
    expect(charlieCb.headers.get("location")).toBe("/?auth_status=signed_in");
    Object.assign(charlieJar, extractCookies(charlieCb));

    const charlieWhitelistAttempt = await runRequest(
      "/api/whitelist",
      { headers: { Cookie: cookieHeader(charlieJar) } },
      emptyEnv,
    );
    expect(charlieWhitelistAttempt.status).toBe(403);

    // Owner removes charlie-outsider -> charlie's session is immediately invalidated
    const delRes = await runRequest(
      `/api/whitelist/${entry.id}`,
      { method: "DELETE", headers: { Cookie: cookieHeader(aliceJar) } },
      emptyEnv,
    );
    expect(delRes.status).toBe(200);

    const charlieMeAfter = await runRequest(
      "/api/me",
      { headers: { Cookie: cookieHeader(charlieJar) } },
      emptyEnv,
    );
    expect(((await charlieMeAfter.json()) as { authenticated: boolean }).authenticated).toBe(false);
  });

  it("links a Discord account for signed-in users without acting as a login method", async () => {
    // Unauthenticated users cannot start /auth/discord/connect
    const unauthConnect = await runRequest("/auth/discord/connect");
    expect(unauthConnect.status).toBe(302);
    expect(unauthConnect.headers.get("location")).toBe("/?auth_error=login_required_for_discord");

    // Sign in with GitHub first
    const aliceJar = await loginWithMockGithub();

    const connectStart = await runRequest("/auth/discord/connect", {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(connectStart.status).toBe(302);
    const discordLoc = new URL(connectStart.headers.get("location")!);
    expect(discordLoc.origin).toBe("https://discord.com");
    const discordState = discordLoc.searchParams.get("state")!;
    Object.assign(aliceJar, extractCookies(connectStart));

    const connectCb = await runRequest(
      `/auth/discord/callback?code=d_code&state=${encodeURIComponent(discordState)}`,
      { headers: { Cookie: cookieHeader(aliceJar) } },
    );
    expect(connectCb.status).toBe(302);
    expect(connectCb.headers.get("location")).toBe("/?discord_status=connected");

    const meRes = await runRequest("/api/me", {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    const meData = (await meRes.json()) as {
      discordConnection: { discordUserId: string; username: string; guildCount: number } | null;
    };
    expect(meData.discordConnection?.discordUserId).toBe("555555555555555555");
    expect(meData.discordConnection?.username).toBe("connected_owner");
    expect(meData.discordConnection?.guildCount).toBe(2);

    // Check mutual servers on tracked target 80351110224678912
    const targetRes = await runRequest("/api/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieHeader(aliceJar) },
      body: JSON.stringify({ discordUserId: "80351110224678912" }),
    });
    const { target } = (await targetRes.json()) as { target: { id: number } };

    const mutualRes = await runRequest(`/api/targets/${target.id}/mutual-guilds`, {
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(mutualRes.status).toBe(200);
    const mutualData = (await mutualRes.json()) as {
      mutualGuilds: Array<{ id: string; name: string; nick: string | null }>;
    };
    expect(mutualData.mutualGuilds).toHaveLength(1);
    expect(mutualData.mutualGuilds[0].name).toBe("Art & Trades");
    expect(mutualData.mutualGuilds[0].nick).toBe("Nelly (Mod)");

    // Disconnect cleanly
    const discRes = await runRequest("/api/discord/disconnect", {
      method: "POST",
      headers: { Cookie: cookieHeader(aliceJar) },
    });
    expect(discRes.status).toBe(200);
    const meAfterDisc = (await (
      await runRequest("/api/me", { headers: { Cookie: cookieHeader(aliceJar) } })
    ).json()) as { discordConnection: unknown };
    expect(meAfterDisc.discordConnection).toBeNull();
  });
});
