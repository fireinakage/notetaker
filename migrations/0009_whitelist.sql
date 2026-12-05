-- Whitelist-only GitHub login control

CREATE TABLE IF NOT EXISTS whitelisted_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  github_login TEXT NOT NULL UNIQUE COLLATE NOCASE,
  note TEXT NOT NULL DEFAULT '',
  added_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

-- Preserve any existing registered real GitHub users automatically
INSERT OR IGNORE INTO whitelisted_users (github_login, note, added_by, created_at)
SELECT github_login, 'Initial owner', 'migration', created_at
FROM users
WHERE github_id != 'demo-user-1';
