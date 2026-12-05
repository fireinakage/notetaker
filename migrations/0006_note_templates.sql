-- Add note_templates table, templates_seeded flag on users, and discord_synced_at on discord_targets

CREATE TABLE IF NOT EXISTS note_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  content_html TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(owner_user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_note_templates_owner
  ON note_templates(owner_user_id, name);

ALTER TABLE users ADD COLUMN templates_seeded INTEGER NOT NULL DEFAULT 0;
ALTER TABLE discord_targets ADD COLUMN discord_synced_at TEXT;
