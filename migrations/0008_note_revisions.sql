-- Store previous revisions of edited notes so users can view or restore older versions

CREATE TABLE IF NOT EXISTS note_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  target_id INTEGER NOT NULL REFERENCES discord_targets(id) ON DELETE CASCADE,
  owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  content_html TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  saved_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_note_revisions_note
  ON note_revisions(note_id, saved_at DESC, id DESC);
