import {
  getSessionUser,
  isGithubOAuthConfigured,
  type RuntimeEnv,
} from "./auth.ts";
import { fetchDiscordProfile, parseDiscordSnowflake } from "./discord.ts";
import { getBaseUrl, jsonResponse, readJsonBody } from "./http.ts";

interface TargetRow {
  id: number;
  owner_user_id: number;
  discord_user_id: string;
  alias: string;
  discord_username: string | null;
  discord_global_name: string | null;
  discord_avatar_url: string | null;
  discord_created_at: string;
  tags: string;
  pinned: number;
  note_count?: number;
  latest_note?: string | null;
  latest_note_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface NoteRow {
  id: number;
  target_id: number;
  owner_user_id: number;
  content: string;
  pinned: number;
  created_at: string;
  updated_at: string;
}

function sanitizeTags(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const tag of rawTags) {
    const t = String(tag || "").trim().slice(0, 32);
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      clean.push(t);
    }
    if (clean.length >= 15) break;
  }
  return clean;
}

function formatTargetRow(row: TargetRow) {
  let tags: string[] = [];
  try {
    tags = JSON.parse(row.tags || "[]") as string[];
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    discordUserId: row.discord_user_id,
    alias: row.alias || "",
    discordUsername: row.discord_username || null,
    discordGlobalName: row.discord_global_name || null,
    discordAvatarUrl: row.discord_avatar_url || null,
    discordCreatedAt: row.discord_created_at,
    tags,
    pinned: Boolean(row.pinned),
    noteCount: row.note_count !== undefined ? Number(row.note_count) : undefined,
    latestNote: row.latest_note !== undefined ? row.latest_note : undefined,
    latestNoteAt: row.latest_note_at !== undefined ? row.latest_note_at : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatNoteRow(row: NoteRow) {
  return {
    id: row.id,
    targetId: row.target_id,
    content: row.content,
    pinned: Boolean(row.pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function handleApiRoute(
  request: Request,
  url: URL,
  env: RuntimeEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response | null> {
  if (!url.pathname.startsWith("/api/")) {
    return null;
  }

  const user = await getSessionUser(request, env);
  const baseUrl = getBaseUrl(request, env.BASE_URL);

  if (url.pathname === "/api/me" && request.method === "GET") {
    return jsonResponse({
      authenticated: Boolean(user),
      user,
      config: {
        githubOAuthConfigured: isGithubOAuthConfigured(env),
        discordLookupConfigured: Boolean(env.DISCORD_BOT_TOKEN?.trim()),
        demoLoginEnabled: String(env.ENABLE_DEMO_LOGIN || "").toLowerCase() === "true",
        callbackUrl: `${baseUrl}/auth/github/callback`,
      },
    });
  }

  if (!user) {
    return jsonResponse({ error: "Authentication required. Please sign in with GitHub." }, 401);
  }

  if (url.pathname === "/api/discord/preview" && request.method === "POST") {
    const parsedBody = await readJsonBody<{ discordUserId?: unknown }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const result = await fetchDiscordProfile(
      parsedBody.data.discordUserId,
      env.DISCORD_BOT_TOKEN,
      fetchImpl,
    );
    if (!result.ok) {
      return jsonResponse({ error: result.error }, result.status);
    }

    const existing = await env.DB.prepare(
      `SELECT id FROM discord_targets WHERE owner_user_id = ? AND discord_user_id = ?`,
    )
      .bind(user.id, result.profile.id)
      .first<{ id: number }>();

    return jsonResponse({
      ...result,
      existingTargetId: existing ? existing.id : null,
    });
  }

  if (url.pathname === "/api/targets" && request.method === "GET") {
    const queryText = (url.searchParams.get("q") || "").trim().toLowerCase();
    const tagFilter = (url.searchParams.get("tag") || "").trim().toLowerCase();

    const { results } = await env.DB.prepare(
      `SELECT
         t.*,
         (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count,
         (SELECT n.content FROM notes n WHERE n.target_id = t.id ORDER BY n.pinned DESC, n.created_at DESC LIMIT 1) AS latest_note,
         (SELECT n.created_at FROM notes n WHERE n.target_id = t.id ORDER BY n.created_at DESC LIMIT 1) AS latest_note_at
       FROM discord_targets t
       WHERE t.owner_user_id = ?
       ORDER BY t.pinned DESC, t.updated_at DESC`,
    )
      .bind(user.id)
      .all<TargetRow>();

    let targets = results.map(formatTargetRow);

    if (tagFilter) {
      targets = targets.filter((t) => t.tags.some((tag) => tag.toLowerCase() === tagFilter));
    }

    if (queryText) {
      const noteMatches = await env.DB.prepare(
        `SELECT DISTINCT target_id
         FROM notes
         WHERE owner_user_id = ? AND LOWER(content) LIKE ?`,
      )
        .bind(user.id, `%${queryText}%`)
        .all<{ target_id: number }>();

      const matchingNoteTargetIds = new Set(noteMatches.results.map((r) => r.target_id));

      targets = targets.filter((t) => {
        if (matchingNoteTargetIds.has(t.id)) return true;
        if (t.discordUserId.includes(queryText)) return true;
        if (t.alias.toLowerCase().includes(queryText)) return true;
        if ((t.discordUsername || "").toLowerCase().includes(queryText)) return true;
        if ((t.discordGlobalName || "").toLowerCase().includes(queryText)) return true;
        if (t.tags.some((tag) => tag.toLowerCase().includes(queryText))) return true;
        return false;
      });
    }

    return jsonResponse({ targets });
  }

  if (url.pathname === "/api/targets" && request.method === "POST") {
    const parsedBody = await readJsonBody<{
      discordUserId?: unknown;
      alias?: unknown;
      initialNote?: unknown;
      tags?: unknown;
    }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const parsed = parseDiscordSnowflake(parsedBody.data.discordUserId);
    if (!parsed.valid) {
      return jsonResponse({ error: parsed.error }, 400);
    }

    const existing = await env.DB.prepare(
      `SELECT * FROM discord_targets WHERE owner_user_id = ? AND discord_user_id = ?`,
    )
      .bind(user.id, parsed.id)
      .first<TargetRow>();

    const alias =
      parsedBody.data.alias !== undefined
        ? String(parsedBody.data.alias).trim().slice(0, 80)
        : null;
    const initialNote =
      parsedBody.data.initialNote !== undefined
        ? String(parsedBody.data.initialNote).trim()
        : "";
    const hasTags = Array.isArray(parsedBody.data.tags);
    const tags = hasTags ? sanitizeTags(parsedBody.data.tags) : [];

    if (existing) {
      const now = new Date().toISOString();
      if (alias !== null || hasTags) {
        await env.DB.prepare(
          `UPDATE discord_targets
           SET alias = ?, tags = ?, updated_at = ?
           WHERE id = ? AND owner_user_id = ?`,
        )
          .bind(
            alias !== null ? alias : existing.alias,
            hasTags ? JSON.stringify(tags) : existing.tags,
            now,
            existing.id,
            user.id,
          )
          .run();
      }

      if (initialNote) {
        await env.DB.prepare(
          `INSERT INTO notes (target_id, owner_user_id, content, pinned, created_at, updated_at)
           VALUES (?, ?, ?, 0, ?, ?)`,
        )
          .bind(existing.id, user.id, initialNote.slice(0, 10000), now, now)
          .run();

        await env.DB.prepare("UPDATE discord_targets SET updated_at = ? WHERE id = ?")
          .bind(now, existing.id)
          .run();
      }

      const updated = await env.DB.prepare(
        `SELECT t.*,
           (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
         FROM discord_targets t WHERE t.id = ?`,
      )
        .bind(existing.id)
        .first<TargetRow>();

      return jsonResponse({
        created: false,
        target: updated ? formatTargetRow(updated) : null,
      });
    }

    const lookup = await fetchDiscordProfile(parsed.id, env.DISCORD_BOT_TOKEN, fetchImpl);
    if (!lookup.ok) {
      return jsonResponse({ error: lookup.error }, lookup.status);
    }

    const profile = lookup.profile;
    const now = new Date().toISOString();

    const insertResult = await env.DB.prepare(
      `INSERT INTO discord_targets (
         owner_user_id, discord_user_id, alias,
         discord_username, discord_global_name, discord_avatar_url,
         discord_created_at, tags, pinned, created_at, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
      .bind(
        user.id,
        profile.id,
        alias || "",
        profile.username,
        profile.globalName,
        profile.avatarUrl,
        profile.createdAt,
        JSON.stringify(tags),
        now,
        now,
      )
      .run();

    const targetId = Number(insertResult.meta.last_row_id);

    if (initialNote) {
      await env.DB.prepare(
        `INSERT INTO notes (target_id, owner_user_id, content, pinned, created_at, updated_at)
         VALUES (?, ?, ?, 0, ?, ?)`,
      )
        .bind(targetId, user.id, initialNote.slice(0, 10000), now, now)
        .run();
    }

    const createdRow = await env.DB.prepare(
      `SELECT t.*,
         (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
       FROM discord_targets t WHERE t.id = ?`,
    )
      .bind(targetId)
      .first<TargetRow>();

    return jsonResponse(
      {
        created: true,
        lookupWarning: lookup.lookupWarning || null,
        target: createdRow ? formatTargetRow(createdRow) : null,
      },
      201,
    );
  }

  // /api/targets/:id/refresh
  const refreshMatch = /^\/api\/targets\/(\d+)\/refresh$/.exec(url.pathname);
  if (refreshMatch && request.method === "POST") {
    const targetId = Number.parseInt(refreshMatch[1], 10);
    const existing = await env.DB.prepare(
      `SELECT * FROM discord_targets WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(targetId, user.id)
      .first<TargetRow>();

    if (!existing) {
      return jsonResponse({ error: "Discord user entry not found." }, 404);
    }

    const lookup = await fetchDiscordProfile(
      existing.discord_user_id,
      env.DISCORD_BOT_TOKEN,
      fetchImpl,
    );
    if (!lookup.ok) {
      return jsonResponse({ error: lookup.error }, lookup.status);
    }

    const now = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE discord_targets
       SET discord_username = COALESCE(?, discord_username),
           discord_global_name = ?,
           discord_avatar_url = ?,
           updated_at = ?
       WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(
        lookup.profile.username,
        lookup.profile.globalName,
        lookup.profile.avatarUrl,
        now,
        targetId,
        user.id,
      )
      .run();

    const updated = await env.DB.prepare(
      `SELECT t.*,
         (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
       FROM discord_targets t WHERE t.id = ?`,
    )
      .bind(targetId)
      .first<TargetRow>();

    return jsonResponse({
      resolved: lookup.resolved,
      lookupWarning: lookup.lookupWarning || null,
      target: updated ? formatTargetRow(updated) : null,
    });
  }

  // /api/targets/:id/notes
  const targetNotesMatch = /^\/api\/targets\/(\d+)\/notes$/.exec(url.pathname);
  if (targetNotesMatch && request.method === "POST") {
    const targetId = Number.parseInt(targetNotesMatch[1], 10);
    const existingTarget = await env.DB.prepare(
      `SELECT id FROM discord_targets WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(targetId, user.id)
      .first<{ id: number }>();

    if (!existingTarget) {
      return jsonResponse({ error: "Discord user entry not found." }, 404);
    }

    const parsedBody = await readJsonBody<{ content?: unknown; pinned?: unknown }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const content = String(parsedBody.data.content || "").trim();
    if (!content) {
      return jsonResponse({ error: "Note content cannot be empty." }, 400);
    }
    if (content.length > 10000) {
      return jsonResponse({ error: "Note content must be 10,000 characters or less." }, 400);
    }

    const pinned = parsedBody.data.pinned ? 1 : 0;
    const now = new Date().toISOString();

    const insertResult = await env.DB.prepare(
      `INSERT INTO notes (target_id, owner_user_id, content, pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind(targetId, user.id, content, pinned, now, now)
      .run();

    await env.DB.prepare("UPDATE discord_targets SET updated_at = ? WHERE id = ?")
      .bind(now, targetId)
      .run();

    const createdNote = await env.DB.prepare("SELECT * FROM notes WHERE id = ?")
      .bind(Number(insertResult.meta.last_row_id))
      .first<NoteRow>();

    return jsonResponse({ note: createdNote ? formatNoteRow(createdNote) : null }, 201);
  }

  // /api/targets/:id
  const targetMatch = /^\/api\/targets\/(\d+)$/.exec(url.pathname);
  if (targetMatch) {
    const targetId = Number.parseInt(targetMatch[1], 10);

    if (request.method === "GET") {
      const target = await env.DB.prepare(
        `SELECT t.*,
           (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
         FROM discord_targets t
         WHERE t.id = ? AND t.owner_user_id = ?`,
      )
        .bind(targetId, user.id)
        .first<TargetRow>();

      if (!target) {
        return jsonResponse({ error: "Discord user entry not found." }, 404);
      }

      const { results: notes } = await env.DB.prepare(
        `SELECT * FROM notes
         WHERE target_id = ? AND owner_user_id = ?
         ORDER BY pinned DESC, created_at DESC, id DESC`,
      )
        .bind(targetId, user.id)
        .all<NoteRow>();

      return jsonResponse({
        target: formatTargetRow(target),
        notes: notes.map(formatNoteRow),
      });
    }

    if (request.method === "PATCH") {
      const existing = await env.DB.prepare(
        `SELECT * FROM discord_targets WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(targetId, user.id)
        .first<TargetRow>();

      if (!existing) {
        return jsonResponse({ error: "Discord user entry not found." }, 404);
      }

      const parsedBody = await readJsonBody<{
        alias?: unknown;
        tags?: unknown;
        pinned?: unknown;
      }>(request);
      if (!parsedBody.ok) return parsedBody.response;

      const alias =
        parsedBody.data.alias !== undefined
          ? String(parsedBody.data.alias).trim().slice(0, 80)
          : existing.alias;
      const tags =
        parsedBody.data.tags !== undefined
          ? JSON.stringify(sanitizeTags(parsedBody.data.tags))
          : existing.tags;
      const pinned =
        parsedBody.data.pinned !== undefined
          ? parsedBody.data.pinned
            ? 1
            : 0
          : existing.pinned;
      const now = new Date().toISOString();

      await env.DB.prepare(
        `UPDATE discord_targets
         SET alias = ?, tags = ?, pinned = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(alias, tags, pinned, now, targetId, user.id)
        .run();

      const updated = await env.DB.prepare(
        `SELECT t.*,
           (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
         FROM discord_targets t WHERE t.id = ?`,
      )
        .bind(targetId)
        .first<TargetRow>();

      return jsonResponse({ target: updated ? formatTargetRow(updated) : null });
    }

    if (request.method === "DELETE") {
      const del = await env.DB.prepare(
        `DELETE FROM discord_targets WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(targetId, user.id)
        .run();

      if (!del.meta.changes) {
        return jsonResponse({ error: "Discord user entry not found." }, 404);
      }
      return jsonResponse({ ok: true });
    }
  }

  // /api/notes/:noteId
  const noteMatch = /^\/api\/notes\/(\d+)$/.exec(url.pathname);
  if (noteMatch) {
    const noteId = Number.parseInt(noteMatch[1], 10);

    if (request.method === "PATCH") {
      const existing = await env.DB.prepare(
        `SELECT * FROM notes WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(noteId, user.id)
        .first<NoteRow>();

      if (!existing) {
        return jsonResponse({ error: "Note not found." }, 404);
      }

      const parsedBody = await readJsonBody<{ content?: unknown; pinned?: unknown }>(request);
      if (!parsedBody.ok) return parsedBody.response;

      let content = existing.content;
      if (parsedBody.data.content !== undefined) {
        content = String(parsedBody.data.content).trim();
        if (!content) {
          return jsonResponse({ error: "Note content cannot be empty." }, 400);
        }
        if (content.length > 10000) {
          return jsonResponse({ error: "Note content must be 10,000 characters or less." }, 400);
        }
      }

      const pinned =
        parsedBody.data.pinned !== undefined
          ? parsedBody.data.pinned
            ? 1
            : 0
          : existing.pinned;
      const now = new Date().toISOString();

      await env.DB.prepare(
        `UPDATE notes SET content = ?, pinned = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(content, pinned, now, noteId, user.id)
        .run();

      await env.DB.prepare("UPDATE discord_targets SET updated_at = ? WHERE id = ?")
        .bind(now, existing.target_id)
        .run();

      const updated = await env.DB.prepare("SELECT * FROM notes WHERE id = ?")
        .bind(noteId)
        .first<NoteRow>();

      return jsonResponse({ note: updated ? formatNoteRow(updated) : null });
    }

    if (request.method === "DELETE") {
      const existing = await env.DB.prepare(
        `SELECT id, target_id FROM notes WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(noteId, user.id)
        .first<{ id: number; target_id: number }>();

      if (!existing) {
        return jsonResponse({ error: "Note not found." }, 404);
      }

      await env.DB.prepare("DELETE FROM notes WHERE id = ? AND owner_user_id = ?")
        .bind(noteId, user.id)
        .run();
      await env.DB.prepare("UPDATE discord_targets SET updated_at = ? WHERE id = ?")
        .bind(new Date().toISOString(), existing.target_id)
        .run();

      return jsonResponse({ ok: true });
    }
  }

  if (url.pathname === "/api/export" && request.method === "GET") {
    const { results: targets } = await env.DB.prepare(
      `SELECT * FROM discord_targets
       WHERE owner_user_id = ?
       ORDER BY pinned DESC, updated_at DESC`,
    )
      .bind(user.id)
      .all<TargetRow>();

    const { results: notes } = await env.DB.prepare(
      `SELECT * FROM notes
       WHERE owner_user_id = ?
       ORDER BY pinned DESC, created_at DESC`,
    )
      .bind(user.id)
      .all<NoteRow>();

    const notesByTarget = new Map<number, ReturnType<typeof formatNoteRow>[]>();
    for (const note of notes) {
      const list = notesByTarget.get(note.target_id) ?? [];
      list.push(formatNoteRow(note));
      notesByTarget.set(note.target_id, list);
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      githubUser: user.login,
      users: targets.map((t) => ({
        ...formatTargetRow(t),
        notes: notesByTarget.get(t.id) ?? [],
      })),
    };

    return jsonResponse(payload, 200, {
      "Content-Disposition": `attachment; filename="cordnotes-${user.login}.json"`,
    });
  }

  return jsonResponse({ error: "API endpoint not found." }, 404);
}
