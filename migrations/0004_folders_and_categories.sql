-- Add user folders (replacing tags for main organization) and colored note categories

CREATE TABLE IF NOT EXISTS user_folders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#5865f2',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(owner_user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_user_folders_owner
  ON user_folders(owner_user_id, name);

ALTER TABLE discord_targets ADD COLUMN folder_id INTEGER REFERENCES user_folders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_targets_folder
  ON discord_targets(owner_user_id, folder_id);

CREATE TABLE IF NOT EXISTS note_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#748ffc',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(owner_user_id, name)
);

ALTER TABLE users ADD COLUMN categories_seeded INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_note_categories_owner
  ON note_categories(owner_user_id, name);
