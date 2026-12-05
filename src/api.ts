import {
  getEnvAllowedGithubUsers,
  getSessionUser,
  isDiscordOAuthConfigured,
  isGithubOAuthConfigured,
  isWhitelistAdmin,
  type RuntimeEnv,
} from "./auth.ts";
import { fetchDiscordProfile, parseDiscordSnowflake } from "./discord.ts";
import { getBaseUrl, jsonResponse, readJsonBody } from "./http.ts";
import { htmlToPlainText, sanitizeNoteHtml } from "./sanitize.ts";

interface FolderRow {
  id: number;
  owner_user_id: number;
  name: string;
  color: string;
  target_count?: number;
  created_at: string;
  updated_at: string;
}

interface CategoryRow {
  id: number;
  owner_user_id: number;
  name: string;
  color: string;
  created_at: string;
  updated_at: string;
}

interface TemplateRow {
  id: number;
  owner_user_id: number;
  name: string;
  category: string;
  content: string;
  content_html: string;
  created_at: string;
  updated_at: string;
}

interface TargetRow {
  id: number;
  owner_user_id: number;
  discord_user_id: string;
  alias: string;
  discord_username: string | null;
  discord_global_name: string | null;
  discord_avatar_url: string | null;
  discord_banner_url: string | null;
  discord_accent_color: string | null;
  discord_bio: string;
  discord_pronouns: string;
  discord_created_at: string;
  discord_synced_at?: string | null;
  folder_id: number | null;
  folder_name?: string | null;
  folder_color?: string | null;
  tags: string;
  pinned: number;
  note_count?: number;
  latest_note?: string | null;
  latest_note_at?: string | null;
  created_at: string;
  updated_at: string;
}

const DEFAULT_NOTE_CATEGORIES: Array<{ name: string; color: string }> = [
  { name: "General", color: "#748ffc" },
  { name: "Context", color: "#3bc9db" },
  { name: "VC / Chat", color: "#51cf66" },
  { name: "Trades", color: "#ffd43b" },
  { name: "Moderation", color: "#ff6b6b" },
  { name: "Reminder", color: "#b197fc" },
];

function sanitizeHexColor(raw: unknown, fallback = "#748ffc"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(trimmed)!;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function formatFolderRow(row: FolderRow) {
  return {
    id: row.id,
    name: row.name,
    color: row.color || "#5865f2",
    targetCount: row.target_count !== undefined ? Number(row.target_count) : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatCategoryRow(row: CategoryRow) {
  return {
    id: row.id,
    name: row.name,
    color: row.color || "#748ffc",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface ProfileHistoryRow {
  id: number;
  target_id: number;
  owner_user_id: number;
  field: string;
  old_value: string | null;
  new_value: string | null;
  changed_at: string;
}

function formatHistoryRow(row: ProfileHistoryRow) {
  return {
    id: row.id,
    field: row.field,
    oldValue: row.old_value,
    newValue: row.new_value,
    changedAt: row.changed_at,
  };
}

async function recordProfileChanges(
  db: D1Database,
  ownerUserId: number,
  targetId: number,
  existing: TargetRow,
  nextProfile: {
    username: string | null;
    globalName: string | null;
    avatarUrl: string | null;
    bannerUrl: string | null;
  },
  changedAt: string,
): Promise<boolean> {
  const nextUsername = nextProfile.username ?? existing.discord_username ?? null;
  const comparisons: Array<{ field: string; oldVal: string | null; newVal: string | null }> = [
    {
      field: "username",
      oldVal: existing.discord_username ?? null,
      newVal: nextUsername,
    },
    {
      field: "global_name",
      oldVal: existing.discord_global_name ?? null,
      newVal: nextProfile.globalName ?? null,
    },
    {
      field: "avatar",
      oldVal: existing.discord_avatar_url ?? null,
      newVal: nextProfile.avatarUrl ?? null,
    },
    {
      field: "banner",
      oldVal: existing.discord_banner_url ?? null,
      newVal: nextProfile.bannerUrl ?? null,
    },
  ];

  let recorded = false;
  for (const item of comparisons) {
    if ((item.oldVal || null) === (item.newVal || null)) continue;
    // Skip logging when both were absent or when first hydrating an unresolved stub without prior value?
    // Actually logging even null -> value for avatar/global_name/banner when user already existed is useful,
    // except avoid noisy empty->empty (handled above).
    await db
      .prepare(
        `INSERT INTO discord_profile_history
           (target_id, owner_user_id, field, old_value, new_value, changed_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(targetId, ownerUserId, item.field, item.oldVal, item.newVal, changedAt)
      .run();
    recorded = true;
  }
  return recorded;
}

function formatTemplateRow(row: TemplateRow) {
  return {
    id: row.id,
    name: row.name,
    category: row.category || "",
    content: row.content,
    contentHtml: row.content_html || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const DEFAULT_NOTE_TEMPLATES: Array<{
  name: string;
  category: string;
  content: string;
  contentHtml: string;
}> = [
  {
    name: "Trade Log",
    category: "Trades",
    content: "Item / Service:\nAgreed Price:\nStatus:",
    contentHtml:
      "<ul><li><b>Item / Service:</b> </li><li><b>Agreed Price:</b> </li><li><b>Status:</b> Pending</li></ul>",
  },
  {
    name: "Moderation Incident",
    category: "Moderation",
    content: "Server / Channel:\nReason:\nAction Taken:",
    contentHtml:
      "<ul><li><b>Server / Channel:</b> </li><li><b>Reason:</b> </li><li><b>Action Taken:</b> </li></ul>",
  },
  {
    name: "First Met",
    category: "Context",
    content: "Where we met:\nShared interests / server:\nNotes:",
    contentHtml:
      "<ul><li><b>Where we met:</b> </li><li><b>Shared interests / server:</b> </li><li><b>Notes:</b> </li></ul>",
  },
];

async function ensureDefaultTemplates(db: D1Database, userId: number): Promise<void> {
  const userRow = await db
    .prepare("SELECT templates_seeded FROM users WHERE id = ?")
    .bind(userId)
    .first<{ templates_seeded: number }>();

  if (!userRow || userRow.templates_seeded) return;

  const now = new Date().toISOString();
  for (const tpl of DEFAULT_NOTE_TEMPLATES) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO note_templates (owner_user_id, name, category, content, content_html, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(userId, tpl.name, tpl.category, tpl.content, tpl.contentHtml, now, now)
      .run();
  }

  await db.prepare("UPDATE users SET templates_seeded = 1 WHERE id = ?").bind(userId).run();
}

async function ensureDefaultCategories(db: D1Database, userId: number): Promise<void> {
  const userRow = await db
    .prepare("SELECT categories_seeded FROM users WHERE id = ?")
    .bind(userId)
    .first<{ categories_seeded: number }>();

  if (!userRow || userRow.categories_seeded) return;

  const now = new Date().toISOString();
  for (const cat of DEFAULT_NOTE_CATEGORIES) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO note_categories (owner_user_id, name, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(userId, cat.name, cat.color, now, now)
      .run();
  }

  // Also preserve any existing custom categories already used in notes
  const { results: usedCats } = await db
    .prepare(
      `SELECT DISTINCT TRIM(category) AS name FROM notes
       WHERE owner_user_id = ? AND TRIM(category) != ''`,
    )
    .bind(userId)
    .all<{ name: string }>();

  for (const row of usedCats) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO note_categories (owner_user_id, name, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(userId, row.name.slice(0, 40), "#748ffc", now, now)
      .run();
  }

  await db.prepare("UPDATE users SET categories_seeded = 1 WHERE id = ?").bind(userId).run();
}

async function resolveOwnedFolderId(
  db: D1Database,
  userId: number,
  rawFolderId: unknown,
): Promise<{ ok: true; folderId: number | null } | { ok: false; response: Response }> {
  if (rawFolderId === null || rawFolderId === "" || rawFolderId === undefined) {
    return { ok: true, folderId: null };
  }
  const id = typeof rawFolderId === "number" ? rawFolderId : Number.parseInt(String(rawFolderId), 10);
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, response: jsonResponse({ error: "Invalid folder ID." }, 400) };
  }
  const folder = await db
    .prepare("SELECT id FROM user_folders WHERE id = ? AND owner_user_id = ?")
    .bind(id, userId)
    .first<{ id: number }>();
  if (!folder) {
    return { ok: false, response: jsonResponse({ error: "Folder not found." }, 404) };
  }
  return { ok: true, folderId: folder.id };
}

interface NoteRow {
  id: number;
  target_id: number;
  owner_user_id: number;
  content: string;
  content_html: string;
  category: string;
  pinned: number;
  archived: number;
  revision_count?: number;
  created_at: string;
  updated_at: string;
}

interface NoteRevisionRow {
  id: number;
  note_id: number;
  target_id: number;
  owner_user_id: number;
  content: string;
  content_html: string;
  category: string;
  saved_at: string;
}

function formatRevisionRow(row: NoteRevisionRow) {
  return {
    id: row.id,
    noteId: row.note_id,
    content: row.content,
    contentHtml: row.content_html || "",
    category: row.category || "",
    savedAt: row.saved_at,
  };
}

function sanitizeCategory(rawCategory: unknown): string {
  if (rawCategory === undefined || rawCategory === null) return "";
  return String(rawCategory).trim().slice(0, 40);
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
    discordBannerUrl: row.discord_banner_url || null,
    discordAccentColor: row.discord_accent_color || null,
    discordBio: row.discord_bio || "",
    discordPronouns: row.discord_pronouns || "",
    discordCreatedAt: row.discord_created_at,
    discordSyncedAt: row.discord_synced_at ?? null,
    folderId: row.folder_id ?? null,
    folderName: row.folder_name ?? null,
    folderColor: row.folder_color ?? null,
    tags,
    pinned: Boolean(row.pinned),
    noteCount: row.note_count !== undefined ? Number(row.note_count) : undefined,
    latestNote: row.latest_note !== undefined ? row.latest_note : undefined,
    latestNoteAt: row.latest_note_at !== undefined ? row.latest_note_at : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_ATTACHMENTS_PER_NOTE = 10;
const SAFE_INLINE_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
]);

interface AttachmentRow {
  id: number;
  note_id: number;
  owner_user_id: number;
  filename: string;
  content_type: string;
  size_bytes: number;
  r2_key: string;
  created_at: string;
}

function sanitizeFilename(raw: string): string {
  const base = raw.replace(/^.*[/\\]/, "").replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "_").trim();
  return (base || "attachment").slice(0, 160);
}

function formatAttachmentRow(row: AttachmentRow) {
  return {
    id: row.id,
    noteId: row.note_id,
    filename: row.filename,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    isImage: SAFE_INLINE_IMAGE_TYPES.has(row.content_type.toLowerCase()),
    url: `/api/attachments/${row.id}`,
    downloadUrl: `/api/attachments/${row.id}?download=1`,
    createdAt: row.created_at,
  };
}

async function loadAttachmentsByNoteIds(
  db: D1Database,
  userId: number,
  noteIds: number[],
): Promise<Map<number, ReturnType<typeof formatAttachmentRow>[]>> {
  const map = new Map<number, ReturnType<typeof formatAttachmentRow>[]>();
  if (noteIds.length === 0) return map;

  const placeholders = noteIds.map(() => "?").join(", ");
  const { results } = await db
    .prepare(
      `SELECT * FROM note_attachments
       WHERE owner_user_id = ? AND note_id IN (${placeholders})
       ORDER BY created_at ASC, id ASC`,
    )
    .bind(userId, ...noteIds)
    .all<AttachmentRow>();

  for (const row of results) {
    const list = map.get(row.note_id) ?? [];
    list.push(formatAttachmentRow(row));
    map.set(row.note_id, list);
  }
  return map;
}

async function deleteR2Keys(env: RuntimeEnv, keys: string[]): Promise<void> {
  if (!env.FILES || keys.length === 0) return;
  await Promise.all(keys.map((key) => env.FILES!.delete(key).catch(() => undefined)));
}

function formatNoteRow(
  row: NoteRow,
  attachments: ReturnType<typeof formatAttachmentRow>[] = [],
) {
  return {
    id: row.id,
    targetId: row.target_id,
    content: row.content,
    contentHtml: row.content_html || "",
    category: row.category || "",
    pinned: Boolean(row.pinned),
    archived: Boolean(row.archived),
    revisionCount: row.revision_count !== undefined ? Number(row.revision_count) : 0,
    attachments,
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
    const canManageWhitelist = user ? await isWhitelistAdmin(env, user) : false;
    let discordConnection: {
      discordUserId: string;
      username: string;
      globalName: string | null;
      avatarUrl: string | null;
      connectedAt: string;
      guildCount: number;
    } | null = null;

    if (user) {
      const conn = await env.DB.prepare(
        `SELECT discord_user_id, discord_username, discord_global_name, discord_avatar_url, guilds_json, connected_at
         FROM discord_connections WHERE user_id = ?`,
      )
        .bind(user.id)
        .first<{
          discord_user_id: string;
          discord_username: string;
          discord_global_name: string | null;
          discord_avatar_url: string | null;
          guilds_json: string;
          connected_at: string;
        }>();
      if (conn) {
        let guildCount = 0;
        try {
          const parsed = JSON.parse(conn.guilds_json || "[]");
          if (Array.isArray(parsed)) guildCount = parsed.length;
        } catch {
          guildCount = 0;
        }
        discordConnection = {
          discordUserId: conn.discord_user_id,
          username: conn.discord_username,
          globalName: conn.discord_global_name || null,
          avatarUrl: conn.discord_avatar_url || null,
          connectedAt: conn.connected_at,
          guildCount,
        };
      }
    }

    return jsonResponse({
      authenticated: Boolean(user),
      user,
      discordConnection,
      config: {
        githubOAuthConfigured: isGithubOAuthConfigured(env),
        discordOAuthConfigured: isDiscordOAuthConfigured(env),
        discordLookupConfigured: Boolean(env.DISCORD_BOT_TOKEN?.trim()),
        demoLoginEnabled: String(env.ENABLE_DEMO_LOGIN || "").toLowerCase() === "true",
        whitelistOnly: true,
        canManageWhitelist,
        callbackUrl: `${baseUrl}/auth/github/callback`,
        discordCallbackUrl: `${baseUrl}/auth/discord/callback`,
      },
    });
  }

  if (!user) {
    return jsonResponse({ error: "Authentication required. Please sign in with GitHub." }, 401);
  }

  // Access Whitelist Management (Owner / Admin only)
  if (url.pathname === "/api/whitelist" && request.method === "GET") {
    if (!(await isWhitelistAdmin(env, user))) {
      return jsonResponse({ error: "Only the whitelist owner can view or manage access." }, 403);
    }
    interface WhitelistRow {
      id: number;
      github_login: string;
      discord_user_id: string;
      note: string;
      added_by: string;
      created_at: string;
    }
    const { results } = await env.DB.prepare(
      `SELECT id, github_login, discord_user_id, note, added_by, created_at
       FROM whitelisted_users
       ORDER BY id ASC`,
    ).all<WhitelistRow>();

    return jsonResponse({
      entries: results.map((r) => ({
        id: r.id,
        githubLogin: r.github_login,
        discordUserId: r.discord_user_id || "",
        note: r.note || "",
        addedBy: r.added_by || "",
        createdAt: r.created_at,
      })),
      envAllowed: getEnvAllowedGithubUsers(env),
    });
  }

  if (url.pathname === "/api/whitelist" && request.method === "POST") {
    if (!(await isWhitelistAdmin(env, user))) {
      return jsonResponse({ error: "Only the whitelist owner can add whitelisted users." }, 403);
    }
    const parsedBody = await readJsonBody<{
      githubLogin?: unknown;
      discordUserId?: unknown;
      note?: unknown;
    }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const rawLogin = String(parsedBody.data.githubLogin ?? "")
      .trim()
      .replace(/^@+/, "");
    if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(rawLogin)) {
      return jsonResponse(
        { error: "Please enter a valid GitHub username (letters, numbers, hyphens)." },
        400,
      );
    }

    let discordUserId = "";
    const rawDiscord = String(parsedBody.data.discordUserId ?? "").trim();
    if (rawDiscord) {
      const parsedSf = parseDiscordSnowflake(rawDiscord);
      if (!parsedSf.valid) {
        return jsonResponse({ error: parsedSf.error }, 400);
      }
      discordUserId = parsedSf.id;
    }

    const note = String(parsedBody.data.note ?? "").trim().slice(0, 120);
    const now = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO whitelisted_users (github_login, discord_user_id, note, added_by, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(github_login) DO UPDATE SET
         discord_user_id = CASE WHEN excluded.discord_user_id != '' THEN excluded.discord_user_id ELSE whitelisted_users.discord_user_id END,
         note = CASE WHEN excluded.note != '' THEN excluded.note ELSE whitelisted_users.note END`,
    )
      .bind(rawLogin, discordUserId, note, user.login, now)
      .run();

    const row = await env.DB.prepare(
      `SELECT id, github_login, discord_user_id, note, added_by, created_at
       FROM whitelisted_users WHERE LOWER(github_login) = LOWER(?)`,
    )
      .bind(rawLogin)
      .first<{
        id: number;
        github_login: string;
        discord_user_id: string;
        note: string;
        added_by: string;
        created_at: string;
      }>();

    return jsonResponse(
      {
        entry: row
          ? {
              id: row.id,
              githubLogin: row.github_login,
              discordUserId: row.discord_user_id || "",
              note: row.note || "",
              addedBy: row.added_by || "",
              createdAt: row.created_at,
            }
          : null,
      },
      201,
    );
  }

  const whitelistDelMatch = /^\/api\/whitelist\/(\d+)$/.exec(url.pathname);
  if (whitelistDelMatch && request.method === "DELETE") {
    if (!(await isWhitelistAdmin(env, user))) {
      return jsonResponse({ error: "Only the whitelist owner can remove whitelisted users." }, 403);
    }
    const entryId = Number.parseInt(whitelistDelMatch[1], 10);
    const row = await env.DB.prepare(
      `SELECT id, github_login FROM whitelisted_users WHERE id = ?`,
    )
      .bind(entryId)
      .first<{ id: number; github_login: string }>();

    if (!row) {
      return jsonResponse({ error: "Whitelist entry not found." }, 404);
    }
    if (row.github_login.toLowerCase() === user.login.toLowerCase()) {
      return jsonResponse({ error: "You cannot remove your own account from the whitelist." }, 400);
    }

    await env.DB.prepare(`DELETE FROM whitelisted_users WHERE id = ?`).bind(entryId).run();
    return jsonResponse({ ok: true });
  }

  // Connected Discord Account management (not a sign-in method)
  if (url.pathname === "/api/discord/disconnect" && request.method === "POST") {
    await env.DB.prepare(`DELETE FROM discord_connections WHERE user_id = ?`).bind(user.id).run();
    return jsonResponse({ ok: true });
  }

  if (url.pathname === "/api/discord/guilds" && request.method === "GET") {
    const conn = await env.DB.prepare(
      `SELECT discord_user_id, guilds_json FROM discord_connections WHERE user_id = ?`,
    )
      .bind(user.id)
      .first<{ discord_user_id: string; guilds_json: string }>();

    if (!conn) {
      return jsonResponse({ connected: false, guilds: [] });
    }

    let userGuilds: Array<{ id: string; name: string; iconUrl: string | null }> = [];
    try {
      const parsed = JSON.parse(conn.guilds_json || "[]");
      if (Array.isArray(parsed)) userGuilds = parsed;
    } catch {
      userGuilds = [];
    }

    const botGuildIds = new Set<string>();
    if (env.DISCORD_BOT_TOKEN?.trim()) {
      try {
        const botRes = await fetchImpl("https://discord.com/api/v10/users/@me/guilds", {
          headers: {
            Authorization: `Bot ${env.DISCORD_BOT_TOKEN.trim()}`,
            "User-Agent": "CordNotes-Cloudflare-Worker",
          },
        });
        if (botRes.ok) {
          const botGuilds = (await botRes.json()) as Array<{ id?: string }>;
          if (Array.isArray(botGuilds)) {
            for (const g of botGuilds) {
              if (g?.id) botGuildIds.add(String(g.id));
            }
          }
        }
      } catch {
        // Ignore transient bot guild fetch failures
      }
    }

    return jsonResponse({
      connected: true,
      guilds: userGuilds.map((g) => ({
        ...g,
        botPresent: botGuildIds.has(g.id),
      })),
    });
  }

  const guildMembersMatch = /^\/api\/discord\/guilds\/(\d+)\/members$/.exec(url.pathname);
  if (guildMembersMatch && request.method === "GET") {
    const guildId = guildMembersMatch[1];
    const conn = await env.DB.prepare(
      `SELECT guilds_json FROM discord_connections WHERE user_id = ?`,
    )
      .bind(user.id)
      .first<{ guilds_json: string }>();

    if (!conn) {
      return jsonResponse({ error: "Connect your Discord account first." }, 400);
    }

    let ownsGuild = false;
    try {
      const parsed = JSON.parse(conn.guilds_json || "[]") as Array<{ id?: string }>;
      ownsGuild = Array.isArray(parsed) && parsed.some((g) => g.id === guildId);
    } catch {
      ownsGuild = false;
    }
    if (!ownsGuild) {
      return jsonResponse({ error: "Server not found in your connected Discord account." }, 403);
    }

    if (!env.DISCORD_BOT_TOKEN?.trim()) {
      return jsonResponse({ error: "Discord bot token is not configured." }, 503);
    }

    const memRes = await fetchImpl(
      `https://discord.com/api/v10/guilds/${guildId}/members?limit=100`,
      {
        headers: {
          Authorization: `Bot ${env.DISCORD_BOT_TOKEN.trim()}`,
          "User-Agent": "CordNotes-Cloudflare-Worker",
        },
      },
    );

    if (!memRes.ok) {
      return jsonResponse(
        {
          error:
            memRes.status === 403
              ? "Cannot list server members: ensure the CordNotes bot is in this server with Server Members Intent enabled."
              : `Discord returned ${memRes.status} while loading members.`,
        },
        memRes.status === 403 ? 403 : 502,
      );
    }

    const rawMembers = (await memRes.json()) as Array<{
      nick?: string | null;
      user?: {
        id?: string;
        username?: string;
        global_name?: string | null;
        avatar?: string | null;
        bot?: boolean;
      };
    }>;

    const { results: tracked } = await env.DB.prepare(
      `SELECT id, discord_user_id FROM discord_targets WHERE owner_user_id = ?`,
    )
      .bind(user.id)
      .all<{ id: number; discord_user_id: string }>();
    const trackedMap = new Map(tracked.map((t) => [t.discord_user_id, t.id]));

    const members = (Array.isArray(rawMembers) ? rawMembers : [])
      .filter((m) => m?.user?.id && !m.user.bot)
      .map((m) => {
        const u = m.user!;
        const id = String(u.id);
        const avatarUrl = u.avatar
          ? `https://cdn.discordapp.com/avatars/${id}/${u.avatar}.${
              u.avatar.startsWith("a_") ? "gif" : "png"
            }?size=128`
          : null;
        return {
          discordUserId: id,
          username: u.username || "",
          globalName: m.nick || u.global_name || null,
          avatarUrl,
          trackedTargetId: trackedMap.get(id) ?? null,
        };
      })
      .sort((a, b) =>
        (a.globalName || a.username || a.discordUserId).localeCompare(
          b.globalName || b.username || b.discordUserId,
        ),
      );

    return jsonResponse({ members });
  }

  const mutualGuildsMatch = /^\/api\/targets\/(\d+)\/mutual-guilds$/.exec(url.pathname);
  if (mutualGuildsMatch && request.method === "GET") {
    const targetId = Number.parseInt(mutualGuildsMatch[1], 10);
    const target = await env.DB.prepare(
      `SELECT discord_user_id FROM discord_targets WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(targetId, user.id)
      .first<{ discord_user_id: string }>();
    if (!target) {
      return jsonResponse({ error: "Discord user entry not found." }, 404);
    }

    const conn = await env.DB.prepare(
      `SELECT guilds_json FROM discord_connections WHERE user_id = ?`,
    )
      .bind(user.id)
      .first<{ guilds_json: string }>();
    if (!conn || !env.DISCORD_BOT_TOKEN?.trim()) {
      return jsonResponse({ mutualGuilds: [] });
    }

    let userGuilds: Array<{ id: string; name: string; iconUrl: string | null }> = [];
    try {
      const parsed = JSON.parse(conn.guilds_json || "[]");
      if (Array.isArray(parsed)) userGuilds = parsed;
    } catch {
      userGuilds = [];
    }
    if (userGuilds.length === 0) {
      return jsonResponse({ mutualGuilds: [] });
    }

    const botRes = await fetchImpl("https://discord.com/api/v10/users/@me/guilds", {
      headers: {
        Authorization: `Bot ${env.DISCORD_BOT_TOKEN.trim()}`,
        "User-Agent": "CordNotes-Cloudflare-Worker",
      },
    }).catch(() => null);

    if (!botRes || !botRes.ok) {
      return jsonResponse({ mutualGuilds: [] });
    }

    const botGuilds = (await botRes.json()) as Array<{ id?: string }>;
    const botGuildIds = new Set((Array.isArray(botGuilds) ? botGuilds : []).map((g) => String(g.id)));
    const sharedCandidates = userGuilds.filter((g) => botGuildIds.has(g.id)).slice(0, 12);

    const mutualGuilds: Array<{
      id: string;
      name: string;
      iconUrl: string | null;
      nick: string | null;
    }> = [];

    await Promise.all(
      sharedCandidates.map(async (g) => {
        try {
          const check = await fetchImpl(
            `https://discord.com/api/v10/guilds/${g.id}/members/${target.discord_user_id}`,
            {
              headers: {
                Authorization: `Bot ${env.DISCORD_BOT_TOKEN!.trim()}`,
                "User-Agent": "CordNotes-Cloudflare-Worker",
              },
            },
          );
          if (check.ok) {
            const memberData = (await check.json()) as { nick?: string | null };
            mutualGuilds.push({
              id: g.id,
              name: g.name,
              iconUrl: g.iconUrl,
              nick: memberData?.nick || null,
            });
          }
        } catch {
          // Ignore individual guild lookup failure
        }
      }),
    );

    return jsonResponse({ mutualGuilds });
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

  // Folders CRUD
  if (url.pathname === "/api/folders" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT f.*,
         (SELECT COUNT(*) FROM discord_targets t WHERE t.folder_id = f.id AND t.owner_user_id = f.owner_user_id) AS target_count
       FROM user_folders f
       WHERE f.owner_user_id = ?
       ORDER BY LOWER(f.name) ASC`,
    )
      .bind(user.id)
      .all<FolderRow>();

    return jsonResponse({ folders: results.map(formatFolderRow) });
  }

  if (url.pathname === "/api/folders" && request.method === "POST") {
    const parsedBody = await readJsonBody<{ name?: unknown; color?: unknown }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const name = String(parsedBody.data.name || "").trim().slice(0, 40);
    if (!name) {
      return jsonResponse({ error: "Folder name cannot be empty." }, 400);
    }

    const dup = await env.DB.prepare(
      "SELECT id FROM user_folders WHERE owner_user_id = ? AND LOWER(name) = LOWER(?)",
    )
      .bind(user.id, name)
      .first<{ id: number }>();
    if (dup) {
      return jsonResponse({ error: `Folder "${name}" already exists.` }, 409);
    }

    const color = sanitizeHexColor(parsedBody.data.color, "#5865f2");
    const now = new Date().toISOString();
    const res = await env.DB.prepare(
      `INSERT INTO user_folders (owner_user_id, name, color, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
      .bind(user.id, name, color, now, now)
      .run();

    const created = await env.DB.prepare("SELECT * FROM user_folders WHERE id = ?")
      .bind(Number(res.meta.last_row_id))
      .first<FolderRow>();

    return jsonResponse({ folder: created ? formatFolderRow({ ...created, target_count: 0 }) : null }, 201);
  }

  const folderMatch = /^\/api\/folders\/(\d+)$/.exec(url.pathname);
  if (folderMatch) {
    const folderId = Number.parseInt(folderMatch[1], 10);

    if (request.method === "PATCH") {
      const existing = await env.DB.prepare(
        "SELECT * FROM user_folders WHERE id = ? AND owner_user_id = ?",
      )
        .bind(folderId, user.id)
        .first<FolderRow>();
      if (!existing) {
        return jsonResponse({ error: "Folder not found." }, 404);
      }

      const parsedBody = await readJsonBody<{ name?: unknown; color?: unknown }>(request);
      if (!parsedBody.ok) return parsedBody.response;

      const name =
        parsedBody.data.name !== undefined
          ? String(parsedBody.data.name).trim().slice(0, 40)
          : existing.name;
      if (!name) {
        return jsonResponse({ error: "Folder name cannot be empty." }, 400);
      }

      if (name.toLowerCase() !== existing.name.toLowerCase()) {
        const dup = await env.DB.prepare(
          "SELECT id FROM user_folders WHERE owner_user_id = ? AND LOWER(name) = LOWER(?) AND id != ?",
        )
          .bind(user.id, name, folderId)
          .first<{ id: number }>();
        if (dup) {
          return jsonResponse({ error: `Folder "${name}" already exists.` }, 409);
        }
      }

      const color =
        parsedBody.data.color !== undefined
          ? sanitizeHexColor(parsedBody.data.color, existing.color)
          : existing.color;
      const now = new Date().toISOString();

      await env.DB.prepare(
        "UPDATE user_folders SET name = ?, color = ?, updated_at = ? WHERE id = ? AND owner_user_id = ?",
      )
        .bind(name, color, now, folderId, user.id)
        .run();

      const updated = await env.DB.prepare(
        `SELECT f.*,
           (SELECT COUNT(*) FROM discord_targets t WHERE t.folder_id = f.id AND t.owner_user_id = f.owner_user_id) AS target_count
         FROM user_folders f WHERE f.id = ?`,
      )
        .bind(folderId)
        .first<FolderRow>();

      return jsonResponse({ folder: updated ? formatFolderRow(updated) : null });
    }

    if (request.method === "DELETE") {
      await env.DB.prepare(
        "UPDATE discord_targets SET folder_id = NULL WHERE folder_id = ? AND owner_user_id = ?",
      )
        .bind(folderId, user.id)
        .run();

      const del = await env.DB.prepare(
        "DELETE FROM user_folders WHERE id = ? AND owner_user_id = ?",
      )
        .bind(folderId, user.id)
        .run();
      if (!del.meta.changes) {
        return jsonResponse({ error: "Folder not found." }, 404);
      }
      return jsonResponse({ ok: true });
    }
  }

  // Note Categories CRUD
  if (url.pathname === "/api/categories" && request.method === "GET") {
    await ensureDefaultCategories(env.DB, user.id);
    const { results } = await env.DB.prepare(
      "SELECT * FROM note_categories WHERE owner_user_id = ? ORDER BY LOWER(name) ASC",
    )
      .bind(user.id)
      .all<CategoryRow>();

    return jsonResponse({ categories: results.map(formatCategoryRow) });
  }

  if (url.pathname === "/api/categories" && request.method === "POST") {
    await ensureDefaultCategories(env.DB, user.id);
    const parsedBody = await readJsonBody<{ name?: unknown; color?: unknown }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const name = String(parsedBody.data.name || "").trim().slice(0, 40);
    if (!name) {
      return jsonResponse({ error: "Category name cannot be empty." }, 400);
    }

    const dup = await env.DB.prepare(
      "SELECT id FROM note_categories WHERE owner_user_id = ? AND LOWER(name) = LOWER(?)",
    )
      .bind(user.id, name)
      .first<{ id: number }>();
    if (dup) {
      return jsonResponse({ error: `Category "${name}" already exists.` }, 409);
    }

    const color = sanitizeHexColor(parsedBody.data.color, "#748ffc");
    const now = new Date().toISOString();
    const res = await env.DB.prepare(
      `INSERT INTO note_categories (owner_user_id, name, color, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
      .bind(user.id, name, color, now, now)
      .run();

    const created = await env.DB.prepare("SELECT * FROM note_categories WHERE id = ?")
      .bind(Number(res.meta.last_row_id))
      .first<CategoryRow>();

    return jsonResponse({ category: created ? formatCategoryRow(created) : null }, 201);
  }

  const categoryMatch = /^\/api\/categories\/(\d+)$/.exec(url.pathname);
  if (categoryMatch) {
    const categoryId = Number.parseInt(categoryMatch[1], 10);

    if (request.method === "PATCH") {
      const existing = await env.DB.prepare(
        "SELECT * FROM note_categories WHERE id = ? AND owner_user_id = ?",
      )
        .bind(categoryId, user.id)
        .first<CategoryRow>();
      if (!existing) {
        return jsonResponse({ error: "Category not found." }, 404);
      }

      const parsedBody = await readJsonBody<{ name?: unknown; color?: unknown }>(request);
      if (!parsedBody.ok) return parsedBody.response;

      const name =
        parsedBody.data.name !== undefined
          ? String(parsedBody.data.name).trim().slice(0, 40)
          : existing.name;
      if (!name) {
        return jsonResponse({ error: "Category name cannot be empty." }, 400);
      }

      if (name.toLowerCase() !== existing.name.toLowerCase()) {
        const dup = await env.DB.prepare(
          "SELECT id FROM note_categories WHERE owner_user_id = ? AND LOWER(name) = LOWER(?) AND id != ?",
        )
          .bind(user.id, name, categoryId)
          .first<{ id: number }>();
        if (dup) {
          return jsonResponse({ error: `Category "${name}" already exists.` }, 409);
        }
      }

      const color =
        parsedBody.data.color !== undefined
          ? sanitizeHexColor(parsedBody.data.color, existing.color)
          : existing.color;
      const now = new Date().toISOString();

      await env.DB.prepare(
        "UPDATE note_categories SET name = ?, color = ?, updated_at = ? WHERE id = ? AND owner_user_id = ?",
      )
        .bind(name, color, now, categoryId, user.id)
        .run();

      if (name !== existing.name) {
        await env.DB.prepare(
          "UPDATE notes SET category = ? WHERE owner_user_id = ? AND LOWER(category) = LOWER(?)",
        )
          .bind(name, user.id, existing.name)
          .run();
      }

      const updated = await env.DB.prepare("SELECT * FROM note_categories WHERE id = ?")
        .bind(categoryId)
        .first<CategoryRow>();

      return jsonResponse({ category: updated ? formatCategoryRow(updated) : null });
    }

    if (request.method === "DELETE") {
      const existing = await env.DB.prepare(
        "SELECT * FROM note_categories WHERE id = ? AND owner_user_id = ?",
      )
        .bind(categoryId, user.id)
        .first<CategoryRow>();
      if (!existing) {
        return jsonResponse({ error: "Category not found." }, 404);
      }

      await env.DB.prepare(
        "UPDATE notes SET category = '' WHERE owner_user_id = ? AND LOWER(category) = LOWER(?)",
      )
        .bind(user.id, existing.name)
        .run();

      await env.DB.prepare("DELETE FROM note_categories WHERE id = ? AND owner_user_id = ?")
        .bind(categoryId, user.id)
        .run();

      return jsonResponse({ ok: true });
    }
  }

  // Note Templates CRUD
  if (url.pathname === "/api/templates" && request.method === "GET") {
    await ensureDefaultTemplates(env.DB, user.id);
    const { results } = await env.DB.prepare(
      "SELECT * FROM note_templates WHERE owner_user_id = ? ORDER BY LOWER(name) ASC",
    )
      .bind(user.id)
      .all<TemplateRow>();

    return jsonResponse({ templates: results.map(formatTemplateRow) });
  }

  if (url.pathname === "/api/templates" && request.method === "POST") {
    await ensureDefaultTemplates(env.DB, user.id);
    const parsedBody = await readJsonBody<{
      name?: unknown;
      category?: unknown;
      content?: unknown;
      contentHtml?: unknown;
    }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const name = String(parsedBody.data.name || "").trim().slice(0, 50);
    if (!name) {
      return jsonResponse({ error: "Template name cannot be empty." }, 400);
    }

    const dup = await env.DB.prepare(
      "SELECT id FROM note_templates WHERE owner_user_id = ? AND LOWER(name) = LOWER(?)",
    )
      .bind(user.id, name)
      .first<{ id: number }>();
    if (dup) {
      return jsonResponse({ error: `Template "${name}" already exists.` }, 409);
    }

    const contentHtml = sanitizeNoteHtml(parsedBody.data.contentHtml);
    const plainFromHtml = htmlToPlainText(contentHtml);
    const content = String(parsedBody.data.content ?? "").trim() || plainFromHtml;
    if (!content) {
      return jsonResponse({ error: "Template body cannot be empty." }, 400);
    }

    const category = sanitizeCategory(parsedBody.data.category);
    const now = new Date().toISOString();
    const res = await env.DB.prepare(
      `INSERT INTO note_templates (owner_user_id, name, category, content, content_html, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(user.id, name, category, content.slice(0, 10000), contentHtml, now, now)
      .run();

    const created = await env.DB.prepare("SELECT * FROM note_templates WHERE id = ?")
      .bind(Number(res.meta.last_row_id))
      .first<TemplateRow>();

    return jsonResponse({ template: created ? formatTemplateRow(created) : null }, 201);
  }

  const templateMatch = /^\/api\/templates\/(\d+)$/.exec(url.pathname);
  if (templateMatch) {
    const templateId = Number.parseInt(templateMatch[1], 10);

    if (request.method === "PATCH") {
      const existing = await env.DB.prepare(
        "SELECT * FROM note_templates WHERE id = ? AND owner_user_id = ?",
      )
        .bind(templateId, user.id)
        .first<TemplateRow>();
      if (!existing) {
        return jsonResponse({ error: "Template not found." }, 404);
      }

      const parsedBody = await readJsonBody<{
        name?: unknown;
        category?: unknown;
        content?: unknown;
        contentHtml?: unknown;
      }>(request);
      if (!parsedBody.ok) return parsedBody.response;

      const name =
        parsedBody.data.name !== undefined
          ? String(parsedBody.data.name).trim().slice(0, 50)
          : existing.name;
      if (!name) {
        return jsonResponse({ error: "Template name cannot be empty." }, 400);
      }

      if (name.toLowerCase() !== existing.name.toLowerCase()) {
        const dup = await env.DB.prepare(
          "SELECT id FROM note_templates WHERE owner_user_id = ? AND LOWER(name) = LOWER(?) AND id != ?",
        )
          .bind(user.id, name, templateId)
          .first<{ id: number }>();
        if (dup) {
          return jsonResponse({ error: `Template "${name}" already exists.` }, 409);
        }
      }

      let content = existing.content;
      let contentHtml = existing.content_html;
      if (parsedBody.data.contentHtml !== undefined || parsedBody.data.content !== undefined) {
        if (parsedBody.data.contentHtml !== undefined) {
          contentHtml = sanitizeNoteHtml(parsedBody.data.contentHtml);
          const plain = htmlToPlainText(contentHtml);
          content =
            parsedBody.data.content !== undefined
              ? String(parsedBody.data.content).trim() || plain
              : plain;
        } else if (parsedBody.data.content !== undefined) {
          content = String(parsedBody.data.content).trim();
          contentHtml = "";
        }
        if (!content) {
          return jsonResponse({ error: "Template body cannot be empty." }, 400);
        }
      }

      const category =
        parsedBody.data.category !== undefined
          ? sanitizeCategory(parsedBody.data.category)
          : existing.category;
      const now = new Date().toISOString();

      await env.DB.prepare(
        `UPDATE note_templates
         SET name = ?, category = ?, content = ?, content_html = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(name, category, content.slice(0, 10000), contentHtml, now, templateId, user.id)
        .run();

      const updated = await env.DB.prepare("SELECT * FROM note_templates WHERE id = ?")
        .bind(templateId)
        .first<TemplateRow>();

      return jsonResponse({ template: updated ? formatTemplateRow(updated) : null });
    }

    if (request.method === "DELETE") {
      const del = await env.DB.prepare(
        "DELETE FROM note_templates WHERE id = ? AND owner_user_id = ?",
      )
        .bind(templateId, user.id)
        .run();
      if (!del.meta.changes) {
        return jsonResponse({ error: "Template not found." }, 404);
      }
      return jsonResponse({ ok: true });
    }
  }

  // Global Activity / All-Notes Search Feed
  if (url.pathname === "/api/activity" && request.method === "GET") {
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const includeArchived = url.searchParams.get("includeArchived") === "1";
    const rawLimit = Number.parseInt(url.searchParams.get("limit") || "120", 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 250) : 120;

    interface ActivityJoinRow extends NoteRow {
      target_discord_user_id: string;
      target_alias: string;
      target_discord_username: string | null;
      target_discord_global_name: string | null;
      target_discord_avatar_url: string | null;
      target_folder_name: string | null;
      target_folder_color: string | null;
    }

    const { results } = await env.DB.prepare(
      `SELECT
         n.*,
         (SELECT COUNT(*) FROM note_revisions r WHERE r.note_id = n.id) AS revision_count,
         t.discord_user_id AS target_discord_user_id,
         t.alias AS target_alias,
         t.discord_username AS target_discord_username,
         t.discord_global_name AS target_discord_global_name,
         t.discord_avatar_url AS target_discord_avatar_url,
         f.name AS target_folder_name,
         f.color AS target_folder_color
       FROM notes n
       JOIN discord_targets t ON t.id = n.target_id
       LEFT JOIN user_folders f ON f.id = t.folder_id
       WHERE n.owner_user_id = ?
         ${includeArchived ? "" : "AND n.archived = 0"}
       ORDER BY n.updated_at DESC, n.id DESC
       LIMIT 300`,
    )
      .bind(user.id)
      .all<ActivityJoinRow>();

    let filtered = results;
    if (q) {
      filtered = results.filter((r) => {
        if (r.content.toLowerCase().includes(q)) return true;
        if ((r.category || "").toLowerCase().includes(q)) return true;
        if (r.target_discord_user_id.includes(q)) return true;
        if ((r.target_alias || "").toLowerCase().includes(q)) return true;
        if ((r.target_discord_username || "").toLowerCase().includes(q)) return true;
        if ((r.target_discord_global_name || "").toLowerCase().includes(q)) return true;
        if ((r.target_folder_name || "").toLowerCase().includes(q)) return true;
        return false;
      });
    }

    const sliced = filtered.slice(0, limit);
    const attachmentsByNote = await loadAttachmentsByNoteIds(
      env.DB,
      user.id,
      sliced.map((r) => r.id),
    );

    return jsonResponse({
      items: sliced.map((r) => ({
        ...formatNoteRow(r, attachmentsByNote.get(r.id) ?? []),
        target: {
          id: r.target_id,
          discordUserId: r.target_discord_user_id,
          alias: r.target_alias || "",
          discordUsername: r.target_discord_username || null,
          discordGlobalName: r.target_discord_global_name || null,
          discordAvatarUrl: r.target_discord_avatar_url || null,
          folderName: r.target_folder_name || null,
          folderColor: r.target_folder_color || null,
        },
      })),
    });
  }

  // Refresh all tracked Discord profiles for the signed-in user
  if (url.pathname === "/api/targets/refresh-all" && request.method === "POST") {
    if (!env.DISCORD_BOT_TOKEN?.trim()) {
      return jsonResponse({ skipped: true, updatedCount: 0, total: 0 });
    }

    const { results: targets } = await env.DB.prepare(
      "SELECT * FROM discord_targets WHERE owner_user_id = ? ORDER BY pinned DESC, updated_at DESC",
    )
      .bind(user.id)
      .all<TargetRow>();

    const now = new Date().toISOString();
    let updatedCount = 0;
    let changedCount = 0;
    let rateLimited = false;

    const batchSize = 5;
    for (let i = 0; i < targets.length && !rateLimited; i += batchSize) {
      const batch = targets.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (target) => {
          const lookup = await fetchDiscordProfile(
            target.discord_user_id,
            env.DISCORD_BOT_TOKEN,
            fetchImpl,
          );
          if (!lookup.ok) return;
          if (!lookup.resolved) {
            if (lookup.lookupWarning?.includes("429")) {
              rateLimited = true;
            }
            return;
          }

          const p = lookup.profile;
          const changed =
            (p.username ?? target.discord_username) !== target.discord_username ||
            p.globalName !== target.discord_global_name ||
            p.avatarUrl !== target.discord_avatar_url ||
            p.bannerUrl !== target.discord_banner_url ||
            p.accentColor !== target.discord_accent_color;

          if (changed) {
            await recordProfileChanges(
              env.DB,
              user.id,
              target.id,
              target,
              {
                username: p.username,
                globalName: p.globalName,
                avatarUrl: p.avatarUrl,
                bannerUrl: p.bannerUrl,
              },
              now,
            );
          }

          await env.DB.prepare(
            `UPDATE discord_targets
             SET discord_username = COALESCE(?, discord_username),
                 discord_global_name = ?,
                 discord_avatar_url = ?,
                 discord_banner_url = ?,
                 discord_accent_color = ?,
                 discord_bio = COALESCE(NULLIF(?, ''), discord_bio),
                 discord_pronouns = COALESCE(NULLIF(?, ''), discord_pronouns),
                 discord_synced_at = ?
             WHERE id = ? AND owner_user_id = ?`,
          )
            .bind(
              p.username,
              p.globalName,
              p.avatarUrl,
              p.bannerUrl,
              p.accentColor,
              p.bio || "",
              p.pronouns || "",
              now,
              target.id,
              user.id,
            )
            .run();

          updatedCount += 1;
          if (changed) changedCount += 1;
        }),
      );
    }

    return jsonResponse({
      skipped: false,
      total: targets.length,
      updatedCount,
      changedCount,
      rateLimited,
      syncedAt: now,
    });
  }

  if (url.pathname === "/api/targets" && request.method === "GET") {
    const queryText = (url.searchParams.get("q") || "").trim().toLowerCase();
    const tagFilter = (url.searchParams.get("tag") || "").trim().toLowerCase();
    const folderFilter = (url.searchParams.get("folder") || "").trim().toLowerCase();

    const { results } = await env.DB.prepare(
      `SELECT
         t.*,
         f.name AS folder_name,
         f.color AS folder_color,
         (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id AND n.archived = 0) AS note_count,
         (SELECT n.content FROM notes n WHERE n.target_id = t.id AND n.archived = 0 ORDER BY n.pinned DESC, n.created_at DESC LIMIT 1) AS latest_note,
         (SELECT n.created_at FROM notes n WHERE n.target_id = t.id AND n.archived = 0 ORDER BY n.created_at DESC LIMIT 1) AS latest_note_at
       FROM discord_targets t
       LEFT JOIN user_folders f ON f.id = t.folder_id
       WHERE t.owner_user_id = ?
       ORDER BY t.pinned DESC, t.updated_at DESC`,
    )
      .bind(user.id)
      .all<TargetRow>();

    let targets = results.map(formatTargetRow);

    if (folderFilter === "none") {
      targets = targets.filter((t) => t.folderId === null);
    } else if (folderFilter) {
      const fid = Number.parseInt(folderFilter, 10);
      if (Number.isInteger(fid)) {
        targets = targets.filter((t) => t.folderId === fid);
      }
    }

    if (tagFilter) {
      targets = targets.filter((t) => t.tags.some((tag) => tag.toLowerCase() === tagFilter));
    }

    if (queryText) {
      const noteMatches = await env.DB.prepare(
        `SELECT DISTINCT target_id
         FROM notes
         WHERE owner_user_id = ? AND (LOWER(content) LIKE ? OR LOWER(category) LIKE ?)`,
      )
        .bind(user.id, `%${queryText}%`, `%${queryText}%`)
        .all<{ target_id: number }>();

      const matchingNoteTargetIds = new Set(noteMatches.results.map((r) => r.target_id));

      targets = targets.filter((t) => {
        if (matchingNoteTargetIds.has(t.id)) return true;
        if (t.discordUserId.includes(queryText)) return true;
        if (t.alias.toLowerCase().includes(queryText)) return true;
        if ((t.discordUsername || "").toLowerCase().includes(queryText)) return true;
        if ((t.discordGlobalName || "").toLowerCase().includes(queryText)) return true;
        if (t.discordBio.toLowerCase().includes(queryText)) return true;
        if (t.discordPronouns.toLowerCase().includes(queryText)) return true;
        if ((t.folderName || "").toLowerCase().includes(queryText)) return true;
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
      folderId?: unknown;
    }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const parsed = parseDiscordSnowflake(parsedBody.data.discordUserId);
    if (!parsed.valid) {
      return jsonResponse({ error: parsed.error }, 400);
    }

    let requestedFolderId: number | null | undefined;
    if (parsedBody.data.folderId !== undefined) {
      const resolved = await resolveOwnedFolderId(env.DB, user.id, parsedBody.data.folderId);
      if (!resolved.ok) return resolved.response;
      requestedFolderId = resolved.folderId;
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
      if (alias !== null || hasTags || requestedFolderId !== undefined) {
        await env.DB.prepare(
          `UPDATE discord_targets
           SET alias = ?, tags = ?, folder_id = ?, updated_at = ?
           WHERE id = ? AND owner_user_id = ?`,
        )
          .bind(
            alias !== null ? alias : existing.alias,
            hasTags ? JSON.stringify(tags) : existing.tags,
            requestedFolderId !== undefined ? requestedFolderId : existing.folder_id,
            now,
            existing.id,
            user.id,
          )
          .run();
      }

      if (!existing.discord_username && !existing.discord_global_name && env.DISCORD_BOT_TOKEN?.trim()) {
        const refreshed = await fetchDiscordProfile(existing.discord_user_id, env.DISCORD_BOT_TOKEN, fetchImpl);
        if (refreshed.ok && refreshed.resolved) {
          await env.DB.prepare(
            `UPDATE discord_targets
             SET discord_username = COALESCE(?, discord_username),
                 discord_global_name = ?,
                 discord_avatar_url = ?,
                 discord_banner_url = ?,
                 discord_accent_color = ?,
                 discord_bio = CASE WHEN discord_bio = '' THEN COALESCE(?, '') ELSE discord_bio END,
                 discord_pronouns = CASE WHEN discord_pronouns = '' THEN COALESCE(?, '') ELSE discord_pronouns END,
                 updated_at = ?
             WHERE id = ? AND owner_user_id = ?`,
          )
            .bind(
              refreshed.profile.username,
              refreshed.profile.globalName,
              refreshed.profile.avatarUrl,
              refreshed.profile.bannerUrl,
              refreshed.profile.accentColor,
              refreshed.profile.bio,
              refreshed.profile.pronouns,
              now,
              existing.id,
              user.id,
            )
            .run();
        }
      }

      if (initialNote) {
        await env.DB.prepare(
          `INSERT INTO notes (target_id, owner_user_id, content, category, pinned, created_at, updated_at)
           VALUES (?, ?, ?, '', 0, ?, ?)`,
        )
          .bind(existing.id, user.id, initialNote.slice(0, 10000), now, now)
          .run();

        await env.DB.prepare("UPDATE discord_targets SET updated_at = ? WHERE id = ?")
          .bind(now, existing.id)
          .run();
      }

      const updated = await env.DB.prepare(
        `SELECT t.*,
           f.name AS folder_name,
           f.color AS folder_color,
           (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id AND n.archived = 0) AS note_count
         FROM discord_targets t
         LEFT JOIN user_folders f ON f.id = t.folder_id
         WHERE t.id = ?`,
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
         discord_banner_url, discord_accent_color, discord_bio, discord_pronouns,
         discord_created_at, folder_id, tags, pinned, created_at, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
      .bind(
        user.id,
        profile.id,
        alias || "",
        profile.username,
        profile.globalName,
        profile.avatarUrl,
        profile.bannerUrl,
        profile.accentColor,
        profile.bio || "",
        profile.pronouns || "",
        profile.createdAt,
        requestedFolderId ?? null,
        JSON.stringify(tags),
        now,
        now,
      )
      .run();

    const targetId = Number(insertResult.meta.last_row_id);

    if (initialNote) {
      await env.DB.prepare(
        `INSERT INTO notes (target_id, owner_user_id, content, category, pinned, created_at, updated_at)
         VALUES (?, ?, ?, '', 0, ?, ?)`,
      )
        .bind(targetId, user.id, initialNote.slice(0, 10000), now, now)
        .run();
    }

    const createdRow = await env.DB.prepare(
      `SELECT t.*,
         f.name AS folder_name,
         f.color AS folder_color,
         (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id AND n.archived = 0) AS note_count
       FROM discord_targets t
       LEFT JOIN user_folders f ON f.id = t.folder_id
       WHERE t.id = ?`,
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
    if (lookup.resolved) {
      await recordProfileChanges(
        env.DB,
        user.id,
        targetId,
        existing,
        {
          username: lookup.profile.username,
          globalName: lookup.profile.globalName,
          avatarUrl: lookup.profile.avatarUrl,
          bannerUrl: lookup.profile.bannerUrl,
        },
        now,
      );
    }

    await env.DB.prepare(
      `UPDATE discord_targets
       SET discord_username = COALESCE(?, discord_username),
           discord_global_name = ?,
           discord_avatar_url = ?,
           discord_banner_url = ?,
           discord_accent_color = ?,
           discord_bio = COALESCE(NULLIF(?, ''), discord_bio),
           discord_pronouns = COALESCE(NULLIF(?, ''), discord_pronouns),
           discord_synced_at = ?,
           updated_at = ?
       WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(
        lookup.profile.username,
        lookup.profile.globalName,
        lookup.profile.avatarUrl,
        lookup.profile.bannerUrl,
        lookup.profile.accentColor,
        lookup.profile.bio || "",
        lookup.profile.pronouns || "",
        now,
        now,
        targetId,
        user.id,
      )
      .run();

    const updated = await env.DB.prepare(
      `SELECT t.*,
         f.name AS folder_name,
         f.color AS folder_color,
         (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id AND n.archived = 0) AS note_count
       FROM discord_targets t
       LEFT JOIN user_folders f ON f.id = t.folder_id
       WHERE t.id = ?`,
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

    const parsedBody = await readJsonBody<{
      content?: unknown;
      contentHtml?: unknown;
      category?: unknown;
      pinned?: unknown;
    }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const rawHtml = parsedBody.data.contentHtml;
    if (typeof rawHtml === "string" && rawHtml.length > 40000) {
      return jsonResponse({ error: "Formatted note is too large." }, 400);
    }

    const contentHtml = sanitizeNoteHtml(rawHtml);
    const plainFromHtml = htmlToPlainText(contentHtml);
    const content = String(parsedBody.data.content ?? "").trim() || plainFromHtml;

    if (!content) {
      return jsonResponse({ error: "Note content cannot be empty." }, 400);
    }
    if (content.length > 10000) {
      return jsonResponse({ error: "Note content must be 10,000 characters or less." }, 400);
    }

    const category = sanitizeCategory(parsedBody.data.category);
    const pinned = parsedBody.data.pinned ? 1 : 0;
    const now = new Date().toISOString();

    const insertResult = await env.DB.prepare(
      `INSERT INTO notes (target_id, owner_user_id, content, content_html, category, pinned, archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
      .bind(targetId, user.id, content, contentHtml, category, pinned, now, now)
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
           f.name AS folder_name,
           f.color AS folder_color,
           (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id AND n.archived = 0) AS note_count
         FROM discord_targets t
         LEFT JOIN user_folders f ON f.id = t.folder_id
         WHERE t.id = ? AND t.owner_user_id = ?`,
      )
        .bind(targetId, user.id)
        .first<TargetRow>();

      if (!target) {
        return jsonResponse({ error: "Discord user entry not found." }, 404);
      }

      const { results: notes } = await env.DB.prepare(
        `SELECT n.*,
           (SELECT COUNT(*) FROM note_revisions r WHERE r.note_id = n.id) AS revision_count
         FROM notes n
         WHERE n.target_id = ? AND n.owner_user_id = ?
         ORDER BY n.pinned DESC, n.created_at DESC, n.id DESC`,
      )
        .bind(targetId, user.id)
        .all<NoteRow>();

      const attachmentsByNote = await loadAttachmentsByNoteIds(
        env.DB,
        user.id,
        notes.map((n) => n.id),
      );

      const { results: historyRows } = await env.DB.prepare(
        `SELECT * FROM discord_profile_history
         WHERE target_id = ? AND owner_user_id = ?
         ORDER BY changed_at DESC, id DESC
         LIMIT 30`,
      )
        .bind(targetId, user.id)
        .all<ProfileHistoryRow>();

      return jsonResponse({
        target: formatTargetRow(target),
        notes: notes.map((n) => formatNoteRow(n, attachmentsByNote.get(n.id) ?? [])),
        history: historyRows.map(formatHistoryRow),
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
        folderId?: unknown;
        pinned?: unknown;
        discordBio?: unknown;
        discordPronouns?: unknown;
      }>(request);
      if (!parsedBody.ok) return parsedBody.response;

      let folderId = existing.folder_id;
      if (parsedBody.data.folderId !== undefined) {
        const resolved = await resolveOwnedFolderId(env.DB, user.id, parsedBody.data.folderId);
        if (!resolved.ok) return resolved.response;
        folderId = resolved.folderId;
      }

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
      const discordBio =
        parsedBody.data.discordBio !== undefined
          ? String(parsedBody.data.discordBio).trim().slice(0, 500)
          : existing.discord_bio;
      const discordPronouns =
        parsedBody.data.discordPronouns !== undefined
          ? String(parsedBody.data.discordPronouns).trim().slice(0, 60)
          : existing.discord_pronouns;
      const now = new Date().toISOString();

      await env.DB.prepare(
        `UPDATE discord_targets
         SET alias = ?, tags = ?, folder_id = ?, pinned = ?, discord_bio = ?, discord_pronouns = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(alias, tags, folderId, pinned, discordBio, discordPronouns, now, targetId, user.id)
        .run();

      const updated = await env.DB.prepare(
        `SELECT t.*,
           f.name AS folder_name,
           f.color AS folder_color,
           (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id AND n.archived = 0) AS note_count
         FROM discord_targets t
         LEFT JOIN user_folders f ON f.id = t.folder_id
         WHERE t.id = ?`,
      )
        .bind(targetId)
        .first<TargetRow>();

      return jsonResponse({ target: updated ? formatTargetRow(updated) : null });
    }

    if (request.method === "DELETE") {
      const { results: r2Rows } = await env.DB.prepare(
        `SELECT a.r2_key
         FROM note_attachments a
         JOIN notes n ON n.id = a.note_id
         WHERE n.target_id = ? AND a.owner_user_id = ?`,
      )
        .bind(targetId, user.id)
        .all<{ r2_key: string }>();

      const del = await env.DB.prepare(
        `DELETE FROM discord_targets WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(targetId, user.id)
        .run();

      if (!del.meta.changes) {
        return jsonResponse({ error: "Discord user entry not found." }, 404);
      }
      await deleteR2Keys(
        env,
        r2Rows.map((r) => r.r2_key),
      );
      return jsonResponse({ ok: true });
    }
  }

  // POST /api/targets/:id/merge
  const mergeMatch = /^\/api\/targets\/(\d+)\/merge$/.exec(url.pathname);
  if (mergeMatch && request.method === "POST") {
    const destId = Number.parseInt(mergeMatch[1], 10);
    const parsedBody = await readJsonBody<{ sourceTargetId?: unknown }>(request);
    if (!parsedBody.ok) return parsedBody.response;

    const sourceId = Number.parseInt(String(parsedBody.data.sourceTargetId ?? ""), 10);
    if (!Number.isInteger(sourceId) || sourceId <= 0) {
      return jsonResponse({ error: "Invalid sourceTargetId." }, 400);
    }
    if (sourceId === destId) {
      return jsonResponse({ error: "Cannot merge a user into itself." }, 400);
    }

    const dest = await env.DB.prepare(
      `SELECT * FROM discord_targets WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(destId, user.id)
      .first<TargetRow>();
    const source = await env.DB.prepare(
      `SELECT * FROM discord_targets WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(sourceId, user.id)
      .first<TargetRow>();

    if (!dest || !source) {
      return jsonResponse({ error: "Discord user entry not found." }, 404);
    }

    const now = new Date().toISOString();
    const notesMove = await env.DB.prepare(
      `UPDATE notes SET target_id = ? WHERE target_id = ? AND owner_user_id = ?`,
    )
      .bind(destId, sourceId, user.id)
      .run();

    await env.DB.prepare(
      `UPDATE note_revisions SET target_id = ? WHERE target_id = ? AND owner_user_id = ?`,
    )
      .bind(destId, sourceId, user.id)
      .run();

    await env.DB.prepare(
      `UPDATE discord_profile_history SET target_id = ? WHERE target_id = ? AND owner_user_id = ?`,
    )
      .bind(destId, sourceId, user.id)
      .run();

    const nextAlias = dest.alias || source.alias || "";
    const nextPronouns = dest.discord_pronouns || source.discord_pronouns || "";
    const nextFolderId = dest.folder_id ?? source.folder_id ?? null;

    await env.DB.prepare(
      `UPDATE discord_targets
       SET alias = ?, discord_pronouns = ?, folder_id = ?, updated_at = ?
       WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(nextAlias, nextPronouns, nextFolderId, now, destId, user.id)
      .run();

    await env.DB.prepare(
      `DELETE FROM discord_targets WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(sourceId, user.id)
      .run();

    const updatedDest = await env.DB.prepare(
      `SELECT t.*,
         f.name AS folder_name,
         f.color AS folder_color,
         (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id AND n.archived = 0) AS note_count
       FROM discord_targets t
       LEFT JOIN user_folders f ON f.id = t.folder_id
       WHERE t.id = ?`,
    )
      .bind(destId)
      .first<TargetRow>();

    return jsonResponse({
      movedNotes: Number(notesMove.meta.changes || 0),
      target: updatedDest ? formatTargetRow(updatedDest) : null,
    });
  }

  // /api/notes/:noteId/attachments
  const noteAttachMatch = /^\/api\/notes\/(\d+)\/attachments$/.exec(url.pathname);
  if (noteAttachMatch && request.method === "POST") {
    if (!env.FILES) {
      return jsonResponse({ error: "File storage (R2) is not configured." }, 503);
    }

    const noteId = Number.parseInt(noteAttachMatch[1], 10);
    const existingNote = await env.DB.prepare(
      "SELECT id, target_id FROM notes WHERE id = ? AND owner_user_id = ?",
    )
      .bind(noteId, user.id)
      .first<{ id: number; target_id: number }>();

    if (!existingNote) {
      return jsonResponse({ error: "Note not found." }, 404);
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return jsonResponse({ error: "Expected multipart/form-data file upload." }, 400);
    }

    const uploadedFiles: File[] = [];
    for (const val of form.getAll("file")) {
      if (val && typeof val === "object" && "arrayBuffer" in val && typeof val.name === "string") {
        uploadedFiles.push(val as File);
      }
    }

    if (uploadedFiles.length === 0) {
      return jsonResponse({ error: "No files uploaded." }, 400);
    }

    const existingCountRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM note_attachments WHERE note_id = ? AND owner_user_id = ?",
    )
      .bind(noteId, user.id)
      .first<{ cnt: number }>();
    const existingCount = Number(existingCountRow?.cnt ?? 0);
    if (existingCount + uploadedFiles.length > MAX_ATTACHMENTS_PER_NOTE) {
      return jsonResponse(
        { error: `A note can have at most ${MAX_ATTACHMENTS_PER_NOTE} attachments.` },
        400,
      );
    }

    for (const file of uploadedFiles) {
      if (file.size <= 0) {
        return jsonResponse({ error: `File "${file.name}" is empty.` }, 400);
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        return jsonResponse(
          { error: `File "${file.name}" exceeds the 10 MB limit.` },
          413,
        );
      }
    }

    const now = new Date().toISOString();
    const createdAttachments: ReturnType<typeof formatAttachmentRow>[] = [];

    for (const file of uploadedFiles) {
      const filename = sanitizeFilename(file.name);
      const contentType = (file.type || "application/octet-stream").slice(0, 120);
      const r2Key = `u/${user.id}/n/${noteId}/${crypto.randomUUID()}-${filename}`;
      const body = await file.arrayBuffer();

      await env.FILES.put(r2Key, body, {
        httpMetadata: { contentType },
      });

      const ins = await env.DB.prepare(
        `INSERT INTO note_attachments (note_id, owner_user_id, filename, content_type, size_bytes, r2_key, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(noteId, user.id, filename, contentType, file.size, r2Key, now)
        .run();

      const row = await env.DB.prepare("SELECT * FROM note_attachments WHERE id = ?")
        .bind(Number(ins.meta.last_row_id))
        .first<AttachmentRow>();
      if (row) {
        createdAttachments.push(formatAttachmentRow(row));
      }
    }

    await env.DB.prepare("UPDATE notes SET updated_at = ? WHERE id = ?")
      .bind(now, noteId)
      .run();

    return jsonResponse({ attachments: createdAttachments }, 201);
  }

  // /api/attachments/:id
  const attachmentMatch = /^\/api\/attachments\/(\d+)$/.exec(url.pathname);
  if (attachmentMatch) {
    const attachmentId = Number.parseInt(attachmentMatch[1], 10);

    if (request.method === "GET") {
      if (!env.FILES) {
        return jsonResponse({ error: "File storage (R2) is not configured." }, 503);
      }

      const row = await env.DB.prepare(
        "SELECT * FROM note_attachments WHERE id = ? AND owner_user_id = ?",
      )
        .bind(attachmentId, user.id)
        .first<AttachmentRow>();
      if (!row) {
        return jsonResponse({ error: "Attachment not found." }, 404);
      }

      const obj = await env.FILES.get(row.r2_key);
      if (!obj) {
        return jsonResponse({ error: "Attachment file missing from storage." }, 404);
      }

      const forceDownload = url.searchParams.get("download") === "1";
      const canInline = !forceDownload && SAFE_INLINE_IMAGE_TYPES.has(row.content_type.toLowerCase());
      const disposition = canInline ? "inline" : "attachment";
      const safeName = row.filename.replaceAll('"', "_");

      const headers = new Headers({
        "Content-Type": row.content_type || "application/octet-stream",
        "Content-Disposition": `${disposition}; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=3600",
      });
      if (obj.size !== undefined) {
        headers.set("Content-Length", String(obj.size));
      }

      return new Response(obj.body, { status: 200, headers });
    }

    if (request.method === "DELETE") {
      const row = await env.DB.prepare(
        "SELECT * FROM note_attachments WHERE id = ? AND owner_user_id = ?",
      )
        .bind(attachmentId, user.id)
        .first<AttachmentRow>();
      if (!row) {
        return jsonResponse({ error: "Attachment not found." }, 404);
      }

      await env.DB.prepare("DELETE FROM note_attachments WHERE id = ? AND owner_user_id = ?")
        .bind(attachmentId, user.id)
        .run();
      await deleteR2Keys(env, [row.r2_key]);

      return jsonResponse({ ok: true });
    }
  }

  // GET /api/notes/:noteId/revisions
  const revListMatch = /^\/api\/notes\/(\d+)\/revisions$/.exec(url.pathname);
  if (revListMatch && request.method === "GET") {
    const noteId = Number.parseInt(revListMatch[1], 10);
    const noteRow = await env.DB.prepare(
      `SELECT id FROM notes WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(noteId, user.id)
      .first<{ id: number }>();
    if (!noteRow) {
      return jsonResponse({ error: "Note not found." }, 404);
    }

    const { results } = await env.DB.prepare(
      `SELECT * FROM note_revisions
       WHERE note_id = ? AND owner_user_id = ?
       ORDER BY saved_at DESC, id DESC
       LIMIT 25`,
    )
      .bind(noteId, user.id)
      .all<NoteRevisionRow>();

    return jsonResponse({ revisions: results.map(formatRevisionRow) });
  }

  // POST /api/notes/:noteId/revisions/:revId/restore
  const revRestoreMatch = /^\/api\/notes\/(\d+)\/revisions\/(\d+)\/restore$/.exec(url.pathname);
  if (revRestoreMatch && request.method === "POST") {
    const noteId = Number.parseInt(revRestoreMatch[1], 10);
    const revId = Number.parseInt(revRestoreMatch[2], 10);

    const existing = await env.DB.prepare(
      `SELECT * FROM notes WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(noteId, user.id)
      .first<NoteRow>();
    if (!existing) {
      return jsonResponse({ error: "Note not found." }, 404);
    }

    const rev = await env.DB.prepare(
      `SELECT * FROM note_revisions WHERE id = ? AND note_id = ? AND owner_user_id = ?`,
    )
      .bind(revId, noteId, user.id)
      .first<NoteRevisionRow>();
    if (!rev) {
      return jsonResponse({ error: "Revision not found." }, 404);
    }

    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO note_revisions (note_id, target_id, owner_user_id, content, content_html, category, saved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        existing.id,
        existing.target_id,
        user.id,
        existing.content,
        existing.content_html || "",
        existing.category || "",
        now,
      )
      .run();

    await env.DB.prepare(
      `UPDATE notes SET content = ?, content_html = ?, category = ?, updated_at = ?
       WHERE id = ? AND owner_user_id = ?`,
    )
      .bind(rev.content, rev.content_html || "", rev.category || "", now, noteId, user.id)
      .run();

    await env.DB.prepare("UPDATE discord_targets SET updated_at = ? WHERE id = ?")
      .bind(now, existing.target_id)
      .run();

    const updated = await env.DB.prepare(
      `SELECT n.*,
         (SELECT COUNT(*) FROM note_revisions r WHERE r.note_id = n.id) AS revision_count
       FROM notes n WHERE n.id = ?`,
    )
      .bind(noteId)
      .first<NoteRow>();

    const attMap = updated ? await loadAttachmentsByNoteIds(env.DB, user.id, [noteId]) : new Map();
    return jsonResponse({
      note: updated ? formatNoteRow(updated, attMap.get(noteId) ?? []) : null,
    });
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

      const parsedBody = await readJsonBody<{
        content?: unknown;
        contentHtml?: unknown;
        category?: unknown;
        pinned?: unknown;
        archived?: unknown;
        skipRevision?: unknown;
      }>(request);
      if (!parsedBody.ok) return parsedBody.response;

      let content = existing.content;
      let contentHtml = existing.content_html;

      if (parsedBody.data.contentHtml !== undefined || parsedBody.data.content !== undefined) {
        if (typeof parsedBody.data.contentHtml === "string" && parsedBody.data.contentHtml.length > 40000) {
          return jsonResponse({ error: "Formatted note is too large." }, 400);
        }

        if (parsedBody.data.contentHtml !== undefined) {
          contentHtml = sanitizeNoteHtml(parsedBody.data.contentHtml);
          const plainFromHtml = htmlToPlainText(contentHtml);
          content =
            parsedBody.data.content !== undefined
              ? String(parsedBody.data.content).trim() || plainFromHtml
              : plainFromHtml;
        } else if (parsedBody.data.content !== undefined) {
          content = String(parsedBody.data.content).trim();
          contentHtml = "";
        }

        if (!content) {
          return jsonResponse({ error: "Note content cannot be empty." }, 400);
        }
        if (content.length > 10000) {
          return jsonResponse({ error: "Note content must be 10,000 characters or less." }, 400);
        }
      }

      const category =
        parsedBody.data.category !== undefined
          ? sanitizeCategory(parsedBody.data.category)
          : existing.category;
      const archived =
        parsedBody.data.archived !== undefined
          ? parsedBody.data.archived
            ? 1
            : 0
          : existing.archived;
      let pinned =
        parsedBody.data.pinned !== undefined
          ? parsedBody.data.pinned
            ? 1
            : 0
          : existing.pinned;
      if (archived === 1) {
        pinned = 0;
      }
      const now = new Date().toISOString();

      const bodyChanged =
        content !== existing.content ||
        (contentHtml || "") !== (existing.content_html || "") ||
        category !== existing.category;

      if (bodyChanged && !parsedBody.data.skipRevision) {
        await env.DB.prepare(
          `INSERT INTO note_revisions (note_id, target_id, owner_user_id, content, content_html, category, saved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(
            existing.id,
            existing.target_id,
            user.id,
            existing.content,
            existing.content_html || "",
            existing.category || "",
            now,
          )
          .run();
      }

      await env.DB.prepare(
        `UPDATE notes SET content = ?, content_html = ?, category = ?, pinned = ?, archived = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
        .bind(content, contentHtml, category, pinned, archived, now, noteId, user.id)
        .run();

      await env.DB.prepare("UPDATE discord_targets SET updated_at = ? WHERE id = ?")
        .bind(now, existing.target_id)
        .run();

      const updated = await env.DB.prepare(
        `SELECT n.*,
           (SELECT COUNT(*) FROM note_revisions r WHERE r.note_id = n.id) AS revision_count
         FROM notes n WHERE n.id = ?`,
      )
        .bind(noteId)
        .first<NoteRow>();

      const attMap = updated ? await loadAttachmentsByNoteIds(env.DB, user.id, [noteId]) : new Map();
      return jsonResponse({
        note: updated ? formatNoteRow(updated, attMap.get(noteId) ?? []) : null,
      });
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

      const { results: r2Rows } = await env.DB.prepare(
        "SELECT r2_key FROM note_attachments WHERE note_id = ? AND owner_user_id = ?",
      )
        .bind(noteId, user.id)
        .all<{ r2_key: string }>();

      await env.DB.prepare("DELETE FROM notes WHERE id = ? AND owner_user_id = ?")
        .bind(noteId, user.id)
        .run();
      await deleteR2Keys(
        env,
        r2Rows.map((r) => r.r2_key),
      );
      await env.DB.prepare("UPDATE discord_targets SET updated_at = ? WHERE id = ?")
        .bind(new Date().toISOString(), existing.target_id)
        .run();

      return jsonResponse({ ok: true });
    }
  }

  if (url.pathname === "/api/export" && request.method === "GET") {
    await ensureDefaultCategories(env.DB, user.id);
    await ensureDefaultTemplates(env.DB, user.id);

    const [{ results: folders }, { results: categories }, { results: templates }, { results: targets }, { results: notes }] =
      await Promise.all([
        env.DB.prepare("SELECT * FROM user_folders WHERE owner_user_id = ? ORDER BY LOWER(name) ASC")
          .bind(user.id)
          .all<FolderRow>(),
        env.DB.prepare("SELECT * FROM note_categories WHERE owner_user_id = ? ORDER BY LOWER(name) ASC")
          .bind(user.id)
          .all<CategoryRow>(),
        env.DB.prepare("SELECT * FROM note_templates WHERE owner_user_id = ? ORDER BY LOWER(name) ASC")
          .bind(user.id)
          .all<TemplateRow>(),
        env.DB.prepare(
          `SELECT t.*, f.name AS folder_name, f.color AS folder_color
           FROM discord_targets t
           LEFT JOIN user_folders f ON f.id = t.folder_id
           WHERE t.owner_user_id = ?
           ORDER BY t.pinned DESC, t.updated_at DESC`,
        )
          .bind(user.id)
          .all<TargetRow>(),
        env.DB.prepare(
          `SELECT * FROM notes
           WHERE owner_user_id = ?
           ORDER BY pinned DESC, created_at DESC`,
        )
          .bind(user.id)
          .all<NoteRow>(),
      ]);

    const notesByTarget = new Map<number, ReturnType<typeof formatNoteRow>[]>();
    for (const note of notes) {
      const list = notesByTarget.get(note.target_id) ?? [];
      list.push(formatNoteRow(note));
      notesByTarget.set(note.target_id, list);
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      githubUser: user.login,
      folders: folders.map(formatFolderRow),
      categories: categories.map(formatCategoryRow),
      templates: templates.map(formatTemplateRow),
      users: targets.map((t) => ({
        ...formatTargetRow(t),
        notes: notesByTarget.get(t.id) ?? [],
      })),
    };

    return jsonResponse(payload, 200, {
      "Content-Disposition": `attachment; filename="cordnotes-${user.login}.json"`,
    });
  }

  if (url.pathname === "/api/import" && request.method === "POST") {
    const parsedBody = await readJsonBody<{
      folders?: Array<{ name?: unknown; color?: unknown }>;
      categories?: Array<{ name?: unknown; color?: unknown }>;
      templates?: Array<{ name?: unknown; category?: unknown; content?: unknown; contentHtml?: unknown }>;
      users?: Array<{
        discordUserId?: unknown;
        alias?: unknown;
        discordUsername?: unknown;
        discordGlobalName?: unknown;
        discordAvatarUrl?: unknown;
        discordBannerUrl?: unknown;
        discordAccentColor?: unknown;
        discordBio?: unknown;
        discordPronouns?: unknown;
        folderName?: unknown;
        tags?: unknown;
        pinned?: unknown;
        notes?: Array<{
          content?: unknown;
          contentHtml?: unknown;
          category?: unknown;
          pinned?: unknown;
          archived?: unknown;
          createdAt?: unknown;
          updatedAt?: unknown;
        }>;
      }>;
    }>(request, 5 * 1024 * 1024);
    if (!parsedBody.ok) return parsedBody.response;

    const data = parsedBody.data;
    if (!Array.isArray(data.users) && !Array.isArray(data.folders) && !Array.isArray(data.categories)) {
      return jsonResponse({ error: "Invalid backup JSON format." }, 400);
    }

    await ensureDefaultCategories(env.DB, user.id);
    await ensureDefaultTemplates(env.DB, user.id);

    const now = new Date().toISOString();
    let importedFolders = 0;
    let importedCategories = 0;
    let importedTemplates = 0;
    let importedTargets = 0;
    let importedNotes = 0;

    // 1. Folders
    const folderIdByName = new Map<string, number>();
    const loadFolderMap = async () => {
      const { results } = await env.DB.prepare(
        "SELECT id, name FROM user_folders WHERE owner_user_id = ?",
      )
        .bind(user.id)
        .all<{ id: number; name: string }>();
      folderIdByName.clear();
      for (const f of results) folderIdByName.set(f.name.toLowerCase(), f.id);
    };
    await loadFolderMap();

    const ensureFolder = async (rawName: unknown, rawColor?: unknown): Promise<number | null> => {
      const name = String(rawName || "").trim().slice(0, 40);
      if (!name) return null;
      const existingId = folderIdByName.get(name.toLowerCase());
      if (existingId) return existingId;
      const color = sanitizeHexColor(rawColor, "#5865f2");
      const res = await env.DB.prepare(
        `INSERT INTO user_folders (owner_user_id, name, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
        .bind(user.id, name, color, now, now)
        .run();
      const newId = Number(res.meta.last_row_id);
      folderIdByName.set(name.toLowerCase(), newId);
      importedFolders += 1;
      return newId;
    };

    for (const f of data.folders ?? []) {
      await ensureFolder(f?.name, f?.color);
    }

    // 2. Categories
    for (const c of data.categories ?? []) {
      const name = sanitizeCategory(c?.name);
      if (!name) continue;
      const exists = await env.DB.prepare(
        "SELECT id FROM note_categories WHERE owner_user_id = ? AND LOWER(name) = LOWER(?)",
      )
        .bind(user.id, name)
        .first<{ id: number }>();
      if (!exists) {
        await env.DB.prepare(
          `INSERT INTO note_categories (owner_user_id, name, color, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
          .bind(user.id, name, sanitizeHexColor(c?.color, "#748ffc"), now, now)
          .run();
        importedCategories += 1;
      }
    }

    // 3. Templates
    for (const tpl of data.templates ?? []) {
      const name = String(tpl?.name || "").trim().slice(0, 50);
      const contentHtml = sanitizeNoteHtml(tpl?.contentHtml);
      const content = String(tpl?.content || "").trim() || htmlToPlainText(contentHtml);
      if (!name || !content) continue;
      const exists = await env.DB.prepare(
        "SELECT id FROM note_templates WHERE owner_user_id = ? AND LOWER(name) = LOWER(?)",
      )
        .bind(user.id, name)
        .first<{ id: number }>();
      if (!exists) {
        await env.DB.prepare(
          `INSERT INTO note_templates (owner_user_id, name, category, content, content_html, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(user.id, name, sanitizeCategory(tpl?.category), content.slice(0, 10000), contentHtml, now, now)
          .run();
        importedTemplates += 1;
      }
    }

    // 4. Users & Notes
    for (const u of data.users ?? []) {
      const parsed = parseDiscordSnowflake(u?.discordUserId);
      if (!parsed.valid) continue;

      const folderId = u?.folderName ? await ensureFolder(u.folderName) : null;
      const existingTarget = await env.DB.prepare(
        "SELECT * FROM discord_targets WHERE owner_user_id = ? AND discord_user_id = ?",
      )
        .bind(user.id, parsed.id)
        .first<TargetRow>();

      let targetId: number;
      if (existingTarget) {
        targetId = existingTarget.id;
        await env.DB.prepare(
          `UPDATE discord_targets
           SET alias = CASE WHEN alias = '' THEN ? ELSE alias END,
               discord_bio = CASE WHEN discord_bio = '' THEN ? ELSE discord_bio END,
               discord_pronouns = CASE WHEN discord_pronouns = '' THEN ? ELSE discord_pronouns END,
               folder_id = COALESCE(folder_id, ?),
               updated_at = ?
           WHERE id = ? AND owner_user_id = ?`,
        )
          .bind(
            String(u?.alias || "").trim().slice(0, 80),
            String(u?.discordBio || "").trim().slice(0, 500),
            String(u?.discordPronouns || "").trim().slice(0, 60),
            folderId,
            now,
            targetId,
            user.id,
          )
          .run();
      } else {
        const res = await env.DB.prepare(
          `INSERT INTO discord_targets (
             owner_user_id, discord_user_id, alias,
             discord_username, discord_global_name, discord_avatar_url,
             discord_banner_url, discord_accent_color, discord_bio, discord_pronouns,
             discord_created_at, folder_id, tags, pinned, created_at, updated_at
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(
            user.id,
            parsed.id,
            String(u?.alias || "").trim().slice(0, 80),
            u?.discordUsername ? String(u.discordUsername).slice(0, 80) : null,
            u?.discordGlobalName ? String(u.discordGlobalName).slice(0, 80) : null,
            u?.discordAvatarUrl ? String(u.discordAvatarUrl).slice(0, 500) : parsed.defaultAvatarUrl,
            u?.discordBannerUrl ? String(u.discordBannerUrl).slice(0, 500) : null,
            u?.discordAccentColor ? sanitizeHexColor(u.discordAccentColor, "#5865f2") : null,
            String(u?.discordBio || "").trim().slice(0, 500),
            String(u?.discordPronouns || "").trim().slice(0, 60),
            parsed.createdAt,
            folderId,
            JSON.stringify(sanitizeTags(u?.tags)),
            u?.pinned ? 1 : 0,
            now,
            now,
          )
          .run();
        targetId = Number(res.meta.last_row_id);
        importedTargets += 1;
      }

      for (const n of u?.notes ?? []) {
        const contentHtml = sanitizeNoteHtml(n?.contentHtml);
        const content = String(n?.content || "").trim() || htmlToPlainText(contentHtml);
        if (!content) continue;

        const createdAt =
          typeof n?.createdAt === "string" && !Number.isNaN(Date.parse(n.createdAt))
            ? n.createdAt
            : now;
        const updatedAt =
          typeof n?.updatedAt === "string" && !Number.isNaN(Date.parse(n.updatedAt))
            ? n.updatedAt
            : createdAt;

        const dupNote = await env.DB.prepare(
          "SELECT id FROM notes WHERE target_id = ? AND owner_user_id = ? AND created_at = ? AND content = ?",
        )
          .bind(targetId, user.id, createdAt, content.slice(0, 10000))
          .first<{ id: number }>();
        if (dupNote) continue;

        await env.DB.prepare(
          `INSERT INTO notes (target_id, owner_user_id, content, content_html, category, pinned, archived, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(
            targetId,
            user.id,
            content.slice(0, 10000),
            contentHtml,
            sanitizeCategory(n?.category),
            n?.pinned ? 1 : 0,
            n?.archived ? 1 : 0,
            createdAt,
            updatedAt,
          )
          .run();
        importedNotes += 1;
      }
    }

    return jsonResponse({
      ok: true,
      importedFolders,
      importedCategories,
      importedTemplates,
      importedTargets,
      importedNotes,
    });
  }

  return jsonResponse({ error: "API endpoint not found." }, 404);
}
