const express = require('express');
const { requireAuth } = require('../auth');
const { fetchDiscordProfile, parseDiscordSnowflake } = require('../discord');

function sanitizeTags(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set();
  const clean = [];
  for (const tag of rawTags) {
    const t = String(tag || '').trim().slice(0, 32);
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      clean.push(t);
    }
    if (clean.length >= 15) break;
  }
  return clean;
}

function formatTargetRow(row) {
  let tags = [];
  try {
    tags = JSON.parse(row.tags || '[]');
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    discordUserId: row.discord_user_id,
    alias: row.alias || '',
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

function formatNoteRow(row) {
  return {
    id: row.id,
    targetId: row.target_id,
    content: row.content,
    pinned: Boolean(row.pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function createApiRouter(db, config, fetchImpl = fetch) {
  const router = express.Router();

  router.get('/me', (req, res) => {
    res.json({
      authenticated: Boolean(req.user),
      user: req.user || null,
      config: {
        githubOAuthConfigured: config.githubOAuthConfigured,
        discordLookupConfigured: config.discordLookupConfigured,
        demoLoginEnabled: config.demoLoginEnabled,
        callbackUrl: `${config.baseUrl}/auth/github/callback`,
      },
    });
  });

  // All routes below require an authenticated GitHub session
  router.use(requireAuth);

  router.post('/discord/preview', async (req, res) => {
    const discordUserId = req.body?.discordUserId;
    const result = await fetchDiscordProfile(discordUserId, config.discordBotToken, fetchImpl);
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }

    const existing = db.prepare(`
      SELECT id FROM discord_targets
      WHERE owner_user_id = ? AND discord_user_id = ?
    `).get(req.user.id, result.profile.id);

    return res.json({
      ...result,
      existingTargetId: existing ? existing.id : null,
    });
  });

  router.get('/targets', (req, res) => {
    const queryText = String(req.query.q || '').trim().toLowerCase();
    const tagFilter = String(req.query.tag || '').trim().toLowerCase();

    const rows = db.prepare(`
      SELECT
        t.*,
        (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count,
        (SELECT n.content FROM notes n WHERE n.target_id = t.id ORDER BY n.pinned DESC, n.created_at DESC LIMIT 1) AS latest_note,
        (SELECT n.created_at FROM notes n WHERE n.target_id = t.id ORDER BY n.created_at DESC LIMIT 1) AS latest_note_at
      FROM discord_targets t
      WHERE t.owner_user_id = ?
      ORDER BY t.pinned DESC, t.updated_at DESC
    `).all(req.user.id);

    let targets = rows.map(formatTargetRow);

    if (tagFilter) {
      targets = targets.filter((t) =>
        t.tags.some((tag) => tag.toLowerCase() === tagFilter)
      );
    }

    if (queryText) {
      const matchingNoteTargetIds = new Set(
        db.prepare(`
          SELECT DISTINCT target_id
          FROM notes
          WHERE owner_user_id = ? AND LOWER(content) LIKE ?
        `).all(req.user.id, `%${queryText}%`).map((r) => r.target_id)
      );

      targets = targets.filter((t) => {
        if (matchingNoteTargetIds.has(t.id)) return true;
        if (t.discordUserId.includes(queryText)) return true;
        if (t.alias.toLowerCase().includes(queryText)) return true;
        if ((t.discordUsername || '').toLowerCase().includes(queryText)) return true;
        if ((t.discordGlobalName || '').toLowerCase().includes(queryText)) return true;
        if (t.tags.some((tag) => tag.toLowerCase().includes(queryText))) return true;
        return false;
      });
    }

    return res.json({ targets });
  });

  router.post('/targets', async (req, res) => {
    const parsed = parseDiscordSnowflake(req.body?.discordUserId);
    if (!parsed.valid) {
      return res.status(400).json({ error: parsed.error });
    }

    const existing = db.prepare(`
      SELECT * FROM discord_targets WHERE owner_user_id = ? AND discord_user_id = ?
    `).get(req.user.id, parsed.id);

    const alias = req.body?.alias !== undefined ? String(req.body.alias).trim().slice(0, 80) : null;
    const initialNote = req.body?.initialNote !== undefined ? String(req.body.initialNote).trim() : '';
    const hasTags = Array.isArray(req.body?.tags);
    const tags = hasTags ? sanitizeTags(req.body.tags) : [];

    if (existing) {
      const now = new Date().toISOString();
      if (alias !== null || hasTags) {
        db.prepare(`
          UPDATE discord_targets
          SET alias = ?, tags = ?, updated_at = ?
          WHERE id = ? AND owner_user_id = ?
        `).run(
          alias !== null ? alias : existing.alias,
          hasTags ? JSON.stringify(tags) : existing.tags,
          now,
          existing.id,
          req.user.id
        );
      }

      if (initialNote) {
        db.prepare(`
          INSERT INTO notes (target_id, owner_user_id, content, pinned, created_at, updated_at)
          VALUES (?, ?, ?, 0, ?, ?)
        `).run(existing.id, req.user.id, initialNote.slice(0, 10000), now, now);

        db.prepare('UPDATE discord_targets SET updated_at = ? WHERE id = ?').run(now, existing.id);
      }

      const updated = db.prepare(`
        SELECT t.*,
          (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
        FROM discord_targets t WHERE t.id = ?
      `).get(existing.id);

      return res.status(200).json({
        created: false,
        target: formatTargetRow(updated),
      });
    }

    const lookup = await fetchDiscordProfile(parsed.id, config.discordBotToken, fetchImpl);
    const profile = lookup.profile;
    const now = new Date().toISOString();

    const info = db.prepare(`
      INSERT INTO discord_targets (
        owner_user_id, discord_user_id, alias,
        discord_username, discord_global_name, discord_avatar_url,
        discord_created_at, tags, pinned, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      req.user.id,
      profile.id,
      alias || '',
      profile.username,
      profile.globalName,
      profile.avatarUrl,
      profile.createdAt,
      JSON.stringify(tags),
      now,
      now
    );

    const targetId = Number(info.lastInsertRowid);

    if (initialNote) {
      db.prepare(`
        INSERT INTO notes (target_id, owner_user_id, content, pinned, created_at, updated_at)
        VALUES (?, ?, ?, 0, ?, ?)
      `).run(targetId, req.user.id, initialNote.slice(0, 10000), now, now);
    }

    const createdRow = db.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
      FROM discord_targets t WHERE t.id = ?
    `).get(targetId);

    return res.status(201).json({
      created: true,
      lookupWarning: lookup.lookupWarning || null,
      target: formatTargetRow(createdRow),
    });
  });

  router.get('/targets/:id', (req, res) => {
    const targetId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ error: 'Invalid target ID.' });
    }

    const target = db.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
      FROM discord_targets t
      WHERE t.id = ? AND t.owner_user_id = ?
    `).get(targetId, req.user.id);

    if (!target) {
      return res.status(404).json({ error: 'Discord user entry not found.' });
    }

    const notes = db.prepare(`
      SELECT * FROM notes
      WHERE target_id = ? AND owner_user_id = ?
      ORDER BY pinned DESC, created_at DESC, id DESC
    `).all(targetId, req.user.id);

    return res.json({
      target: formatTargetRow(target),
      notes: notes.map(formatNoteRow),
    });
  });

  router.patch('/targets/:id', (req, res) => {
    const targetId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ error: 'Invalid target ID.' });
    }

    const existing = db.prepare(`
      SELECT * FROM discord_targets WHERE id = ? AND owner_user_id = ?
    `).get(targetId, req.user.id);

    if (!existing) {
      return res.status(404).json({ error: 'Discord user entry not found.' });
    }

    const alias = req.body?.alias !== undefined
      ? String(req.body.alias).trim().slice(0, 80)
      : existing.alias;
    const tags = req.body?.tags !== undefined
      ? JSON.stringify(sanitizeTags(req.body.tags))
      : existing.tags;
    const pinned = req.body?.pinned !== undefined
      ? (req.body.pinned ? 1 : 0)
      : existing.pinned;
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE discord_targets
      SET alias = ?, tags = ?, pinned = ?, updated_at = ?
      WHERE id = ? AND owner_user_id = ?
    `).run(alias, tags, pinned, now, targetId, req.user.id);

    const updated = db.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
      FROM discord_targets t WHERE t.id = ?
    `).get(targetId);

    return res.json({ target: formatTargetRow(updated) });
  });

  router.post('/targets/:id/refresh', async (req, res) => {
    const targetId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ error: 'Invalid target ID.' });
    }

    const existing = db.prepare(`
      SELECT * FROM discord_targets WHERE id = ? AND owner_user_id = ?
    `).get(targetId, req.user.id);

    if (!existing) {
      return res.status(404).json({ error: 'Discord user entry not found.' });
    }

    const lookup = await fetchDiscordProfile(existing.discord_user_id, config.discordBotToken, fetchImpl);
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE discord_targets
      SET discord_username = COALESCE(?, discord_username),
          discord_global_name = ?,
          discord_avatar_url = ?,
          updated_at = ?
      WHERE id = ? AND owner_user_id = ?
    `).run(
      lookup.profile.username,
      lookup.profile.globalName,
      lookup.profile.avatarUrl,
      now,
      targetId,
      req.user.id
    );

    const updated = db.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM notes n WHERE n.target_id = t.id) AS note_count
      FROM discord_targets t WHERE t.id = ?
    `).get(targetId);

    return res.json({
      resolved: lookup.resolved,
      lookupWarning: lookup.lookupWarning || null,
      target: formatTargetRow(updated),
    });
  });

  router.delete('/targets/:id', (req, res) => {
    const targetId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ error: 'Invalid target ID.' });
    }

    const result = db.prepare(`
      DELETE FROM discord_targets WHERE id = ? AND owner_user_id = ?
    `).run(targetId, req.user.id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Discord user entry not found.' });
    }

    return res.json({ ok: true });
  });

  router.post('/targets/:id/notes', (req, res) => {
    const targetId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(targetId)) {
      return res.status(400).json({ error: 'Invalid target ID.' });
    }

    const existingTarget = db.prepare(`
      SELECT id FROM discord_targets WHERE id = ? AND owner_user_id = ?
    `).get(targetId, req.user.id);

    if (!existingTarget) {
      return res.status(404).json({ error: 'Discord user entry not found.' });
    }

    const content = String(req.body?.content || '').trim();
    if (!content) {
      return res.status(400).json({ error: 'Note content cannot be empty.' });
    }
    if (content.length > 10000) {
      return res.status(400).json({ error: 'Note content must be 10,000 characters or less.' });
    }

    const pinned = req.body?.pinned ? 1 : 0;
    const now = new Date().toISOString();

    const info = db.prepare(`
      INSERT INTO notes (target_id, owner_user_id, content, pinned, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(targetId, req.user.id, content, pinned, now, now);

    db.prepare(`
      UPDATE discord_targets SET updated_at = ? WHERE id = ?
    `).run(now, targetId);

    const createdNote = db.prepare('SELECT * FROM notes WHERE id = ?').get(Number(info.lastInsertRowid));
    return res.status(201).json({ note: formatNoteRow(createdNote) });
  });

  router.patch('/notes/:noteId', (req, res) => {
    const noteId = Number.parseInt(req.params.noteId, 10);
    if (!Number.isInteger(noteId)) {
      return res.status(400).json({ error: 'Invalid note ID.' });
    }

    const existing = db.prepare(`
      SELECT * FROM notes WHERE id = ? AND owner_user_id = ?
    `).get(noteId, req.user.id);

    if (!existing) {
      return res.status(404).json({ error: 'Note not found.' });
    }

    let content = existing.content;
    if (req.body?.content !== undefined) {
      content = String(req.body.content).trim();
      if (!content) {
        return res.status(400).json({ error: 'Note content cannot be empty.' });
      }
      if (content.length > 10000) {
        return res.status(400).json({ error: 'Note content must be 10,000 characters or less.' });
      }
    }

    const pinned = req.body?.pinned !== undefined ? (req.body.pinned ? 1 : 0) : existing.pinned;
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE notes SET content = ?, pinned = ?, updated_at = ?
      WHERE id = ? AND owner_user_id = ?
    `).run(content, pinned, now, noteId, req.user.id);

    db.prepare('UPDATE discord_targets SET updated_at = ? WHERE id = ?').run(now, existing.target_id);

    const updated = db.prepare('SELECT * FROM notes WHERE id = ?').get(noteId);
    return res.json({ note: formatNoteRow(updated) });
  });

  router.delete('/notes/:noteId', (req, res) => {
    const noteId = Number.parseInt(req.params.noteId, 10);
    if (!Number.isInteger(noteId)) {
      return res.status(400).json({ error: 'Invalid note ID.' });
    }

    const existing = db.prepare(`
      SELECT id, target_id FROM notes WHERE id = ? AND owner_user_id = ?
    `).get(noteId, req.user.id);

    if (!existing) {
      return res.status(404).json({ error: 'Note not found.' });
    }

    db.prepare('DELETE FROM notes WHERE id = ? AND owner_user_id = ?').run(noteId, req.user.id);
    db.prepare('UPDATE discord_targets SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), existing.target_id);

    return res.json({ ok: true });
  });

  router.get('/export', (req, res) => {
    const targets = db.prepare(`
      SELECT * FROM discord_targets
      WHERE owner_user_id = ?
      ORDER BY pinned DESC, updated_at DESC
    `).all(req.user.id);

    const notes = db.prepare(`
      SELECT * FROM notes
      WHERE owner_user_id = ?
      ORDER BY pinned DESC, created_at DESC
    `).all(req.user.id);

    const notesByTarget = new Map();
    for (const note of notes) {
      if (!notesByTarget.has(note.target_id)) {
        notesByTarget.set(note.target_id, []);
      }
      notesByTarget.get(note.target_id).push(formatNoteRow(note));
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      githubUser: req.user.login,
      users: targets.map((t) => ({
        ...formatTargetRow(t),
        notes: notesByTarget.get(t.id) || [],
      })),
    };

    res.setHeader('Content-Disposition', `attachment; filename="cordnotes-${req.user.login}.json"`);
    return res.json(payload);
  });

  return router;
}

module.exports = { createApiRouter };
